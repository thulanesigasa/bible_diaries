import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {confirmationEmail} from '../src/lib/waitlist-mail.mjs';
import {handleUnsubscribe,unsubscribeUrl} from '../src/lib/waitlist-unsubscribe.mjs';
import {PROJECT_URL} from '../src/lib/waitlist.mjs';

const id='ebf700ca-b42c-486e-8f56-6bb8a7215cf5';
const env={SITE_ROLE:'waitlist',WAITLIST_UNSUBSCRIBE_SECRET:'a'.repeat(64),SUPABASE_URL:PROJECT_URL,SUPABASE_SERVICE_ROLE_KEY:'test-db',WAITLIST_MAIL_FROM:'updates@news.biblediaries.co.za'};
const post=(url,body=new URLSearchParams({'List-Unsubscribe':'One-Click'}))=>new Request(url,{method:'POST',body});

test('the confirmation links to support and includes a recipient-specific unsubscribe button and mail headers',()=>{
 const job={id,email:'person@example.invalid',first_name:'Test'};
 const mail=confirmationEmail(job,env);
 const url=unsubscribeUrl(id,env);
 assert.equal(mail.headers['List-Unsubscribe'],`<${url}>`);
 assert.equal(mail.headers['List-Unsubscribe-Post'],'List-Unsubscribe=One-Click');
 assert.ok(mail.html.includes(`href="${url}"`));
 assert.ok(mail.html.includes('https://waiting.biblediaries.co.za/support#contact'));
 assert.ok(mail.html.includes('https://waiting.biblediaries.co.za/logo.png'));
 assert.doesNotMatch(mail.html,/mailto:|ts-industries\.com/);
 assert.equal(mail.reply_to,undefined);
 assert.doesNotMatch(url,/person|example\.invalid/);
});

test('a GET preview never unsubscribes, while a valid unsigned-cookie-free POST can',async()=>{
 const url=unsubscribeUrl(id,env);
 let calls=0;
 const fetcher=async (path,{body})=>{
   calls++;
   assert.equal(path,PROJECT_URL+'/rest/v1/rpc/bible_diaries_unsubscribe_receipt');
   assert.deepEqual(JSON.parse(body),{p_receipt_id:id});
   return new Response(null,{status:204});
 };
 const options={env,fetcher};
 const preview=await handleUnsubscribe(new Request(url),options);
 assert.equal(preview.status,200);
 assert.match(await preview.text(),/Confirm below/);
 assert.equal(preview.headers.get('Referrer-Policy'),'no-referrer');
 const altered=new URL(url);
 altered.searchParams.set('token',altered.searchParams.get('token').replace(/^./,'a'));
 assert.equal((await handleUnsubscribe(post(altered),options)).status,404);
 assert.equal((await handleUnsubscribe(post(url,new URLSearchParams({'List-Unsubscribe':'Something else'})),options)).status,400);
 assert.equal(calls,0);
 assert.match(await (await handleUnsubscribe(post(url),options)).text(),/You’re unsubscribed/);
 const form=new FormData();form.set('List-Unsubscribe','One-Click');
 assert.equal((await handleUnsubscribe(post(url,form),options)).status,200);
 assert.equal(calls,2);
});

test('unsubscribing removes only the old receipt signup and never removes a later rejoin',async()=>{
 const db=new PGlite();
 const migrations=['20261112003812_waitlist_confirmation_outbox.sql','20261201092226_unsubscribe_bible_diaries_waitlist.sql','20261201104829_record_waitlist_unsubscribes.sql'];
 try {
   await db.exec("create role anon;create role authenticated;create role service_role bypassrls;create schema private;create table public.bible_diaries_waitlist(email text primary key,first_name text);grant all on public.bible_diaries_waitlist to service_role;");
   for(const name of migrations) await db.exec(await readFile(new URL('../../supabase/migrations/'+name,import.meta.url),'utf8'));
   await db.exec("set role service_role;insert into public.bible_diaries_waitlist values('first@example.invalid','First'),('second@example.invalid','Second');");
   const old=(await db.query("select id from private.waitlist_confirmation_outbox where email='first@example.invalid'")).rows[0].id;
   assert.equal((await db.query("select has_function_privilege('anon','public.bible_diaries_unsubscribe_receipt(uuid)','execute') allowed")).rows[0].allowed,false);
   await db.query('select public.bible_diaries_unsubscribe_receipt($1)',[old]);
   assert.deepEqual((await db.query('select email from public.bible_diaries_waitlist')).rows,[{email:'second@example.invalid'}]);
   await db.exec("insert into public.bible_diaries_waitlist values('first@example.invalid','Joined again');");
   await db.query('select public.bible_diaries_unsubscribe_receipt($1)',[old]);
   assert.equal((await db.query('select count(*)::int count from public.bible_diaries_waitlist')).rows[0].count,2);
   const {activity}=(await db.query('select public.bible_diaries_waitlist_unsubscribe_activity() as activity')).rows[0];
   assert.equal(activity.total,1);
   assert.equal(activity.today,1);
   assert.equal(activity.recent.length,1);
   assert.equal((await db.query("select has_function_privilege('authenticated','public.bible_diaries_waitlist_unsubscribe_activity()','execute') allowed")).rows[0].allowed,false);
 }finally{await db.close();}
});
