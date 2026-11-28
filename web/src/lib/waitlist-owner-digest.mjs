const dashboard='https://admin.biblediaries.co.za/admin/waitlist';

export async function sendOwnerDigest({env,fetcher,rpc}){
 const job=await rpc('claim_waitlist_owner_digest',{});
 if(job===null)return {sent:false};
 if(!job||!/^\d{4}-\d{2}-\d{2}$/.test(job.day)||!Number.isSafeInteger(job.count)||job.count<0||typeof job.lease!=='string')throw Error('Invalid daily digest job');

 const subject='Bible Diaries · Daily waitlist summary';
 const count=`${job.count} new ${job.count===1?'signup':'signups'}`;
 const response=await fetcher('https://api.resend.com/emails',{
  method:'POST',
  headers:{Authorization:`Bearer ${env.RESEND_API_KEY}`,'Content-Type':'application/json','Idempotency-Key':`bible-diaries-owner-digest/${job.day}`},
  body:JSON.stringify({
   from:`Bible Diaries <${env.WAITLIST_MAIL_FROM}>`,
   to:[env.WAITLIST_OWNER_DIGEST_TO],
   subject,
   text:`Bible Diaries daily waitlist summary\n\n${job.day} (South African time): ${count}.\n\nOpen waitlist dashboard: ${dashboard}`,
   html:`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${subject}</title></head><body style="margin:0;background:#f2f7ff;color:#111827;font-family:Arial,sans-serif"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 12px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:540px;background:#fff;border-top:5px solid #1d4ed8"><tr><td style="padding:24px"><p style="color:#1d4ed8;font-weight:bold">BIBLE DIARIES</p><h1 style="font-size:26px">Daily waitlist summary</h1><p>${job.day} · South African time</p><p style="padding:14px;background:#fff3f8;border-left:3px solid #f472b6;font-size:24px;font-weight:bold">${count}</p><p><a href="${dashboard}" style="color:#1d4ed8;font-weight:bold">Open waitlist dashboard</a></p></td></tr></table></td></tr></table></body></html>`,
  }),
  signal:AbortSignal.timeout(8000),
 });
 if(!response.ok||!(await response.json()).id)throw Error('Daily digest delivery not accepted');
 if(await rpc('finish_waitlist_owner_digest',{p_day:job.day,p_lease:job.lease})!==true)throw Error('Daily digest was not acknowledged');
 return {sent:true};
}
