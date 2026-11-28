import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {handleMailCron} from '../src/lib/waitlist-mail.mjs';
import {PROJECT_URL} from '../src/lib/waitlist.mjs';

const env={
 SITE_ROLE:'waitlist',SUPABASE_URL:PROJECT_URL,SUPABASE_SERVICE_ROLE_KEY:'test-db',RESEND_API_KEY:'test-mail',
 WAITLIST_MAIL_FROM:'updates@news.biblediaries.co.za',WAITLIST_MAIL_REPLY_TO:'support@biblediaries.co.za',
 WAITLIST_MAIL_CRON_SECRET:'x'.repeat(32),WAITLIST_OWNER_DIGEST_ENABLED:'true',WAITLIST_OWNER_DIGEST_TO:'owner@example.com',
};
const request=(token='')=>new Request('https://waiting.biblediaries.co.za/api/internal/waitlist-mail',{
 method:'POST',headers:{'x-waitlist-mail-job':'owner-digest',authorization:`Bearer ${token}`},
});

test('digest requires scheduler authorization, uses only the configured recipient, and retries on provider failure',async()=>{
 const never=()=>assert.fail('Unexpected fetch');
 assert.equal((await handleMailCron(request('wrong'),{env,fetcher:never})).status,401);
 assert.deepEqual(await (await handleMailCron(request(env.WAITLIST_MAIL_CRON_SECRET),{env:{...env,WAITLIST_OWNER_DIGEST_ENABLED:'false'},fetcher:never})).json(),{disabled:true});
 for(const status of [200,429]){
  let finished=false;
  const fetcher=async(url,options)=>{
   if(url.endsWith('/claim_waitlist_owner_digest'))return Response.json({day:'2026-11-27',count:0,lease:'lease'});
   if(url.endsWith('/finish_waitlist_owner_digest')){
    finished=true;assert.deepEqual(JSON.parse(options.body),{p_day:'2026-11-27',p_lease:'lease'});return Response.json(true);
   }
   assert.equal(url,'https://api.resend.com/emails');
   assert.equal(options.headers['Idempotency-Key'],'bible-diaries-owner-digest/2026-11-27');
   const message=JSON.parse(options.body);
   assert.deepEqual(message.to,['owner@example.com']);
   assert.match(message.text,/0 new signups/);
   assert.match(message.html,/https:\/\/admin\.biblediaries\.co\.za\/admin\/waitlist/);
   return Response.json({id:'test-provider-id'},{status});
  };
  const response=await handleMailCron(request(env.WAITLIST_MAIL_CRON_SECRET),{env,fetcher});
  assert.equal(response.status,status===200?200:503);
  assert.equal(finished,status===200);
 }
});

test('digest counts the previous Johannesburg day, freezes its count, and cannot send after completion',async()=>{
 const db=new PGlite();
 try{
  await db.exec(`
   CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;
   CREATE SCHEMA private;
   CREATE TABLE public.bible_diaries_waitlist(consented_at timestamptz);
   GRANT USAGE ON SCHEMA private TO service_role;
   GRANT SELECT ON public.bible_diaries_waitlist TO service_role;
   WITH day AS (SELECT (now() AT TIME ZONE 'Africa/Johannesburg')::date AS today)
   INSERT INTO public.bible_diaries_waitlist
   SELECT (today::timestamp AT TIME ZONE 'Africa/Johannesburg')+offset_time
   FROM day CROSS JOIN (VALUES (interval '-24 hours 1 second'), (interval '-24 hours' - interval '1 second'), (interval '-1 second'), (interval '0 seconds')) AS offsets(offset_time);
  `);
  await db.exec(await readFile(new URL('../../supabase/migrations/20261128140000_waitlist_owner_digest.sql',import.meta.url),'utf8'));
  assert.equal((await db.query("SELECT has_function_privilege('authenticated','public.claim_waitlist_owner_digest()','execute') AS allowed")).rows[0].allowed,false);
  await db.exec('SET ROLE service_role');
  const claim=async()=> (await db.query('SELECT public.claim_waitlist_owner_digest() AS job')).rows[0].job;
  const first=await claim();
  assert.equal(first.count,2);
  assert.equal(await claim(),null);
  await db.exec("RESET ROLE; DELETE FROM public.bible_diaries_waitlist; UPDATE private.waitlist_owner_digest SET locked_until=now()-interval '1 second'; SET ROLE service_role;");
  const retry=await claim();
  assert.equal(retry.count,first.count);
  assert.notEqual(retry.lease,first.lease);
  const finish=async(lease)=> (await db.query('SELECT public.finish_waitlist_owner_digest($1,$2) AS finished',[retry.day,lease])).rows[0].finished;
  assert.equal(await finish(first.lease),false);
  assert.equal(await finish(retry.lease),true);
  assert.equal(await claim(),null);
 }finally{await db.close();}
});
