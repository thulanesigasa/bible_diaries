import {timingSafeEqual} from 'node:crypto';
import {waitlistEnabled} from './deployment.mjs';
import {PROJECT_URL} from './waitlist.mjs';
import {sendOwnerDigest} from './waitlist-owner-digest.mjs';
import {unsubscribeUrl,WAITLIST_SUPPORT_URL} from './waitlist-unsubscribe.mjs';
const escapeHtml=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const mailbox=value=>typeof value==='string'&&value.length<255&&/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(value);
function senderConfigured(env){return waitlistEnabled(env)&&env.SUPABASE_URL===PROJECT_URL&&!!env.SUPABASE_SERVICE_ROLE_KEY&&!!env.RESEND_API_KEY&&mailbox(env.WAITLIST_MAIL_FROM)&&/@(?:[a-z0-9-]+\.)*biblediaries\.co\.za$/i.test(env.WAITLIST_MAIL_FROM);}
export function mailConfigured(env){return senderConfigured(env)&&env.WAITLIST_CONFIRMATION_EMAILS==='true';}
export function confirmationEmail(job,env){
 const name=typeof job.first_name==='string'?job.first_name.slice(0,80).trim():'';
 const support=WAITLIST_SUPPORT_URL;
 const unsubscribeLink=unsubscribeUrl(job.id,env);
 const subject='You’re on the Bible Diaries waiting list';
 const greeting=name?`Hi ${name},`:'Hi there,';
 const intro='Your spot on the Bible Diaries waiting list is confirmed. We’ll email this address when the app launches.';
 const stores='Google Play and Huawei AppGallery are planned first, with Apple App Store to follow. We haven’t announced a release date yet.';
 const account='Joining the waitlist does not create an app account or verify ownership of this email address.';
 const unsubscribe=unsubscribeLink
  ? `If you didn’t sign up or no longer want launch updates, unsubscribe here: ${unsubscribeLink}`
  : `To leave the waitlist, use the contact form and choose “Unsubscribe from the waitlist”: ${support}`;
 const site='https://biblediaries.co.za/';
 const text=[greeting,intro,stores,`Explore Bible Diaries: ${site}`,account,unsubscribe,`Need help? Use our contact form: ${support}`,'The Bible Diaries team'].join('\n\n');
 const html=`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escapeHtml(subject)}</title></head>
<body style="margin:0;padding:0;background-color:#f2f7ff;color:#111827;font-family:Arial,Helvetica,sans-serif;">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all;">Your spot is saved. We’ll email you when Bible Diaries launches.</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#f2f7ff;"><tr><td align="center" style="padding:24px 12px;">
<!--[if mso]><table role="presentation" width="560" cellpadding="0" cellspacing="0"><tr><td><![endif]-->
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background-color:#ffffff;border:1px solid #dbe7f9;border-radius:16px;">
<tr><td style="padding:28px 24px 20px;border-top:5px solid #1d4ed8;">
<table role="presentation" cellpadding="0" cellspacing="0"><tr>
<td style="padding-right:10px;"><img src="https://waiting.biblediaries.co.za/logo.png" width="64" height="64" alt="" style="display:block;border:0;"></td>
<td style="font-size:19px;line-height:24px;font-weight:bold;color:#111827;">Bible <span style="color:#1d4ed8;">Diaries</span></td>
</tr></table>
</td></tr>
<tr><td style="padding:0 24px 24px;">
<p style="margin:0 0 10px;color:#1d4ed8;font-size:12px;line-height:18px;font-weight:bold;letter-spacing:1px;">WAITLIST CONFIRMED</p>
<h1 style="margin:0 0 20px;font-size:34px;line-height:1.15;color:#111827;">You’re on the list<span style="color:#db2777;">!</span></h1>
<p style="margin:0 0 12px;font-size:16px;line-height:1.55;">${escapeHtml(greeting)}</p>
<p style="margin:0 0 18px;font-size:16px;line-height:1.55;">${escapeHtml(intro)}</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td style="padding:14px 16px;background-color:#fff3f8;border-left:3px solid #f472b6;font-size:15px;line-height:1.55;"><strong>What happens next</strong><br>${escapeHtml(stores)}</td></tr></table>
<table role="presentation" cellpadding="0" cellspacing="0" style="margin-top:24px;"><tr><td bgcolor="#1d4ed8" style="background-color:#1d4ed8;border-radius:8px;"><a href="${site}" style="display:inline-block;padding:13px 20px;color:#ffffff;font-size:15px;font-weight:bold;text-decoration:none;">Explore Bible Diaries</a></td></tr></table>
<p style="margin:24px 0 0;font-size:15px;line-height:1.55;">The Bible Diaries team</p>
</td></tr>
<tr><td style="padding:18px 24px;border-top:1px solid #dbe7f9;color:#475569;font-size:13px;line-height:1.6;">
<p style="margin:0 0 12px;">${escapeHtml(account)}</p>
<p style="margin:0 0 12px;">Need help? <a href="${support}" style="color:#1d4ed8;">Use the Bible Diaries contact form</a>. Please don’t reply to this automated email.</p>
${unsubscribeLink
  ? `<p style="margin:0;">If you didn’t sign up or no longer want launch updates, <a href="${unsubscribeLink}" style="display:inline-block;padding:7px 12px;border:1px solid #b9c9e7;border-radius:6px;color:#123790;text-decoration:none;">Unsubscribe</a>.</p>`
  : `<p style="margin:0;"><a href="${support}" style="color:#1d4ed8;">Use the contact form to unsubscribe</a>.</p>`}
</td></tr></table>
<!--[if mso]></td></tr></table><![endif]-->
</td></tr></table></body></html>`;
 return {from:`Bible Diaries <${env.WAITLIST_MAIL_FROM}>`,to:[job.email],subject,text,html,
  ...(unsubscribeLink?{headers:{'List-Unsubscribe':`<${unsubscribeLink}>`,'List-Unsubscribe-Post':'List-Unsubscribe=One-Click'}}:{})};
}
const privateMailRpc=(env,fetcher)=>async(name,body)=>{const r=await fetcher(`${PROJECT_URL}/rest/v1/rpc/${name}`,{method:'POST',headers:{'Content-Type':'application/json',apikey:env.SUPABASE_SERVICE_ROLE_KEY,Authorization:`Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`},body:JSON.stringify(body),signal:AbortSignal.timeout(5000),cache:'no-store'});if(!r.ok)throw Error('Mail queue unavailable');return r.json();};
export async function drainConfirmationQueue({env=process.env,fetcher=fetch,limit=1}={}){
 const stats={sent:0,retry:0,failed:0};if(!mailConfigured(env))return {...stats,disabled:true};
 const rpc=privateMailRpc(env,fetcher);
 for(let index=0;index<Math.min(Math.max(limit,1),5);index++){
  const job=await rpc('claim_waitlist_confirmation',{p_daily_limit:Math.min(100,Math.max(1,Number(env.WAITLIST_MAIL_DAILY_LIMIT)||40))});if(!job)break;
  let outcome='retry',provider=null,delay=Math.min(3600,60*2**job.attempts);
  try{
   const r=await fetcher('https://api.resend.com/emails',{method:'POST',headers:{Authorization:`Bearer ${env.RESEND_API_KEY}`,'Content-Type':'application/json','Idempotency-Key':`bible-diaries-waitlist/${job.id}`},body:JSON.stringify(confirmationEmail(job,env)),signal:AbortSignal.timeout(8000)});
   if(r.ok){const data=await r.json();if(typeof data.id==='string'&&data.id.length){outcome='sent';provider=data.id;}}
   else if(r.status===429){delay=Math.max(delay,Math.min(21600,Number(r.headers.get('retry-after'))||3600));}
   else if(r.status<500)outcome='failed';
  }catch{/* Retry the durable job. Never log recipient details, provider bodies or credentials. */}
  const saved=await rpc('finish_waitlist_confirmation',{p_id:job.id,p_lease:job.lease,p_outcome:outcome,p_provider_id:provider,p_retry_seconds:delay});
  if(saved)stats[outcome]++;
  if(outcome!=='sent')break;
 }
 return stats;
}
export async function handleMailCron(request,{env=process.env,fetcher=fetch}={}){
 const headers={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'};
 const digest=request.headers.get('x-waitlist-mail-job')==='owner-digest';
 if(typeof env.WAITLIST_MAIL_CRON_SECRET!=='string'||env.WAITLIST_MAIL_CRON_SECRET.length<32)return Response.json({error:'Mail service unavailable'},{status:503,headers});
 const received=Buffer.from(request.headers.get('authorization')||''),expected=Buffer.from('Bearer '+env.WAITLIST_MAIL_CRON_SECRET);
 if(received.length!==expected.length||!timingSafeEqual(received,expected))return Response.json({error:'Unauthorized'},{status:401,headers});
 if(digest){
  if(env.WAITLIST_OWNER_DIGEST_ENABLED!=='true')return Response.json({disabled:true},{headers});
  if(!senderConfigured(env)||!mailbox(env.WAITLIST_OWNER_DIGEST_TO))return Response.json({error:'Mail service unavailable'},{status:503,headers});
  try{return Response.json(await sendOwnerDigest({env,fetcher,rpc:privateMailRpc(env,fetcher)}),{headers});}
  catch{return Response.json({error:'Mail processing unavailable'},{status:503,headers});}
 }
 if(!mailConfigured(env))return Response.json({error:'Mail service unavailable'},{status:503,headers});
 try{return Response.json(await drainConfirmationQueue({env,fetcher,limit:1}),{headers});}catch{return Response.json({error:'Mail processing unavailable'},{status:503,headers});}
}
