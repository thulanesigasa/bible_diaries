import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {handleSupport} from '../src/lib/support.mjs';
import {PROJECT_URL} from '../src/lib/waitlist.mjs';

const env = {
  SITE_ROLE: 'waitlist', SITE_URL: 'https://waiting.biblediaries.co.za', WAITLIST_TRUSTED_IP_HEADER: 'cf-connecting-ip',
  WAITLIST_RATE_LIMIT_SALT: 's'.repeat(32), SUPABASE_URL: PROJECT_URL, SUPABASE_SERVICE_ROLE_KEY: 'test-db',
  SUPPORT_CONTACT_TO: 'support@example.invalid', RESEND_API_KEY: 'test-sender', WAITLIST_MAIL_FROM: 'updates@news.biblediaries.co.za',
};
const valid = {name: 'Test Visitor', email: ' Visitor@example.invalid ', topic: 'waitlist', message: 'I did not get my confirmation.', website: ''};
const request = (body = valid, extra = {}) => new Request(env.SITE_URL + '/api/support', {
  method:'POST', headers:{Origin:env.SITE_URL,'Content-Type':'application/json','cf-connecting-ip':'192.0.2.10',...extra},
  body:JSON.stringify(body),
});

test('routes the message only to the configured inbox with a validated visitor reply address', async () => {
  const order = [];
  const response = await handleSupport(request({...valid, to:'attacker@example.invalid', message:'Text <em>only</em> please.'}), {
    env, fetcher: async (url, options) => {
      order.push(url);
      const body = JSON.parse(options.body);
      if (url.startsWith(PROJECT_URL)) {
        assert.match(body.p_ip_hash, /^[a-f0-9]{64}$/);
        assert.equal(options.headers.Authorization, 'Bearer test-db');
        return Response.json(true);
      }
      assert.deepEqual(body.to, ['support@example.invalid']);
      assert.equal(body.reply_to,'visitor@example.invalid');
      assert.equal(body.subject,'Bible Diaries support: Waitlist or missing confirmation');
      assert.match(body.text, /Text <em>only<\/em> please/);
      assert.equal(body.html,undefined);
      return Response.json({id:'fake-provider-id'});
    },
  });
  assert.equal(response.status,200);
  assert.deepEqual(await response.json(),{success:true});
  assert.deepEqual(order,[`${PROJECT_URL}/rest/v1/rpc/bible_diaries_claim_support_attempt`,'https://api.resend.com/emails']);
});

test('blocks forged origins, bad fields and spam before sending, and reports provider failure', async () => {
  const blocked = [
    [request(valid,{Origin:'https://other.example.invalid'}),403],
    [request({...valid,topic:'__proto__'}),400],
    [request({...valid,email:'bad\n@example.invalid'}),400],
    [request({...valid,website:'bot'}),400],
  ];
  for (const [req, status] of blocked) {
    let calls=0;
    assert.equal((await handleSupport(req,{env,fetcher:async()=>{calls++;}})).status,status);
    assert.equal(calls,0);
  }
  let calls=0;
  assert.equal((await handleSupport(request(),{env,fetcher:async()=>{calls++;return Response.json(false);}})).status,429);
  assert.equal(calls,1);
  const failure=await handleSupport(request(),{env,fetcher:async url=>url.startsWith(PROJECT_URL)?Response.json(true):new Response('private vendor error',{status:422})});
  assert.equal(failure.status,503);
  assert.doesNotMatch(JSON.stringify(await failure.json()),/vendor|example\.invalid/);
});

test('enforces private per-network and global sending budgets in the database', async () => {
  const db=new PGlite();
  try {
    await db.exec('create role anon; create role authenticated; create role service_role bypassrls; create schema private; grant usage on schema private to service_role;');
    await db.exec(await readFile(new URL('../../supabase/migrations/20261201090244_limit_bible_diaries_support_requests.sql',import.meta.url),'utf8'));
    await db.exec('set role anon');
    await assert.rejects(db.query('select public.bible_diaries_claim_support_attempt($1)',['a'.repeat(64)]),/permission denied/);
    await db.exec('reset role; set role service_role;');
    const claim=async hash=>(await db.query('select public.bible_diaries_claim_support_attempt($1) allowed',[hash])).rows[0].allowed;
    for (let index=0;index<3;index++) assert.equal(await claim('a'.repeat(64)),true);
    assert.equal(await claim('a'.repeat(64)),false);
    for (let index=0;index<17;index++) assert.equal(await claim(index.toString(16).padStart(64,'0')),true);
    assert.equal(await claim('c'.repeat(64)),false);
  } finally { await db.close(); }
});
