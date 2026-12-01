import {createHmac,timingSafeEqual} from 'node:crypto';
import {waitlistEnabled} from './deployment.mjs';
import {PROJECT_URL} from './waitlist.mjs';

export const WAITLIST_SUPPORT_URL = 'https://waiting.biblediaries.co.za/support#contact';
const receiptPattern = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const idPattern = new RegExp('^'+receiptPattern+'$');
const tokenPattern = new RegExp('^('+receiptPattern+')\\.([A-Za-z0-9_-]{43})$');
const validSecret = (secret) => typeof secret === 'string' && secret.length >= 32;
const signature = (id,secret) => createHmac('sha256',secret).update('biblediaries:waitlist-unsubscribe:v1:'+id).digest('base64url');

export function unsubscribeUrl(id,env) {
  const secret=env.WAITLIST_UNSUBSCRIBE_SECRET;
  if(typeof id!=='string'||!idPattern.test(id)||!validSecret(secret))return null;
  return 'https://waiting.biblediaries.co.za/unsubscribe?token='+id+'.'+signature(id,secret);
}

const headers={
  'Content-Type':'text/html; charset=utf-8',
  'Cache-Control':'private, no-store',
  'Referrer-Policy':'no-referrer',
  'X-Robots-Tag':'noindex, nofollow',
  'X-Content-Type-Options':'nosniff',
  'Content-Security-Policy':"default-src 'none'; img-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'; style-src 'unsafe-inline'",
};
const html=(title,body,status=200)=>new Response(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title} | Bible Diaries</title><style>body{margin:0;background:#f5f8ff;color:#141b32;font:17px/1.55 system-ui,sans-serif;padding:24px}main{max-width:540px;margin:clamp(16px,12vh,100px) auto;padding:clamp(20px,5vw,40px);background:white;border-top:5px solid #1d4ed8}h1{line-height:1.2;font-size:clamp(26px,5vw,38px)}strong{color:#1d4ed8}button{background:#1d4ed8;color:white;border:0;padding:12px 18px;border-radius:6px;font:inherit;font-weight:650;cursor:pointer}a{color:#1d4ed8}</style></head><body><main><strong>Bible Diaries</strong><h1>${title}</h1>${body}<p><a href="${WAITLIST_SUPPORT_URL}">Contact Bible Diaries support</a></p></main></body></html>`,{status,headers});

async function isOneClickRequest(request) {
  const contentType=request.headers.get('content-type')||'';
  if(!/^(application\/x-www-form-urlencoded|multipart\/form-data)(?:\s*;|$)/i.test(contentType)||Number(request.headers.get('content-length')||0)>4096)return false;
  const reader=request.body?.getReader();
  if(!reader)return false;
  const parts=[];let bytes=0;
  try {
    for(;;){
      const {done,value}=await reader.read();
      if(done)break;
      bytes+=value.byteLength;
      if(bytes>4096){await reader.cancel();return false;}
      parts.push(value);
    }
    const data=await new Response(Buffer.concat(parts),{headers:{'Content-Type':contentType}}).formData();
    return data.getAll('List-Unsubscribe').length===1&&data.get('List-Unsubscribe')==='One-Click';
  }catch{return false;}
  finally{reader.releaseLock();}
}

export async function handleUnsubscribe(request,{env=process.env,fetcher=fetch}={}){
  if(!waitlistEnabled(env))return html('Page unavailable','<p>Use the link in your Bible Diaries email.</p>',404);
  const secret=env.WAITLIST_UNSUBSCRIBE_SECRET;
  const token=new URL(request.url).searchParams.get('token')||'';
  const match=tokenPattern.exec(token);
  if(!match||!validSecret(secret)||!timingSafeEqual(Buffer.from(match[2]),Buffer.from(signature(match[1],secret)))){
    return html('Unsubscribe link unavailable','<p>Use the link in your latest Bible Diaries email or contact support for help.</p>',404);
  }
  if(request.method==='GET'||request.method==='HEAD'){
    return html('Unsubscribe from launch updates?',`<p>Confirm below to leave the Bible Diaries waitlist. This won’t change any Bible Diaries app account.</p><form method="post" action="/unsubscribe?token=${token}"><button name="List-Unsubscribe" value="One-Click" type="submit">Unsubscribe</button></form>`);
  }
  if(request.method!=='POST'||!await isOneClickRequest(request))return html('Unsubscribe not completed','<p>Open the link in your email and use the Unsubscribe button.</p>',400);
  const failed=()=>html('Unsubscribe not completed','<p>Please try again shortly or contact support.</p>',503);
  if(env.SUPABASE_URL!==PROJECT_URL||!env.SUPABASE_SERVICE_ROLE_KEY)return failed();
  try{
    const r=await fetcher(`${PROJECT_URL}/rest/v1/rpc/bible_diaries_unsubscribe_receipt`,{
      method:'POST',headers:{'Content-Type':'application/json',apikey:env.SUPABASE_SERVICE_ROLE_KEY,Authorization:'Bearer '+env.SUPABASE_SERVICE_ROLE_KEY},
      body:JSON.stringify({p_receipt_id:match[1]}),cache:'no-store',signal:AbortSignal.timeout(5000),
    });
    if(!r.ok)return failed();
    return html('You’re unsubscribed','<p>You won’t receive Bible Diaries waitlist launch updates for this signup.</p>');
  }catch{return failed();}
}
