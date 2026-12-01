import {normalizePhone} from './phone.mjs';
import {waitlistEnabled} from './deployment.mjs';
import { createHmac } from 'node:crypto';
import { isIP } from 'node:net';
export const PROJECT_URL = 'https://fspfwidfdnqvpgmipate.supabase.co';
const duplicateMessages = new Map([
  ['duplicate_email', 'This email address is already on the waiting list. No new confirmation email was sent.'],
  ['duplicate_phone', 'This phone number is already on the waiting list. No new confirmation email was sent.'],
  ['duplicate_contact', 'These contact details are already on the waiting list. No new confirmation email was sent.'],
]);
function reply(status, body) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...(status === 429 ? { 'Retry-After': '900' } : {}) } });
}
export function normalizeEmail(value) {
  if (typeof value !== 'string') return null;
  const email = value.trim().toLowerCase();
  if (email.length > 254 || !/^[a-z0-9!#$%&'*+/=?^_`{|}~.-]+@[a-z0-9.-]+\.[a-z]{2,63}$/.test(email)) return null;
  const [local, domain] = email.split('@');
  if (local.length > 64 || local.startsWith('.') || local.endsWith('.') || local.includes('..')) return null;
  if (domain.split('.').some(label => !label || label.length > 63 || label.startsWith('-') || label.endsWith('-'))) return null;
  return email;
}
export async function readBody(request, maxBytes = 4096) {
  if (Number(request.headers.get('content-length') || 0) > maxBytes) throw new RangeError();
  const reader = request.body?.getReader();
  if (!reader) throw new SyntaxError();
  let length = 0; const chunks = [];
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > maxBytes) { await reader.cancel(); throw new RangeError(); }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}
export async function handleWaitlist(request, { env = process.env, fetcher = fetch, onAccepted = () => {} } = {}) {
  if(!waitlistEnabled(env))return reply(404,{error:'Use the dedicated waiting-list website.'});
  if (request.method !== 'POST') return reply(405, { error: 'Method not allowed.' });
  const { SUPABASE_URL: project, SUPABASE_SERVICE_ROLE_KEY: secret, WAITLIST_RATE_LIMIT_SALT: salt, SITE_URL: site, WAITLIST_TRUSTED_IP_HEADER: header } = env;
  if (project !== PROJECT_URL || !secret || !salt || salt.length < 32 || !site || !header || !/^[a-z0-9-]+$/i.test(header)) return reply(503, { error: 'The waiting list is not ready yet. Please try again later.' });
  let origin;
  try { const parsed = new URL(site); if (!['http:', 'https:'].includes(parsed.protocol)) throw new Error(); origin = parsed.origin; } catch { return reply(503, { error: 'The waiting list is temporarily unavailable.' }); }
  if (request.headers.get('origin') !== origin) return reply(403, { error: 'Please submit the form from the Bible Diaries website.' });
  if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type') || '')) return reply(415, { error: 'A JSON request is required.' });
  const ip = request.headers.get(header)?.trim();
  if (!ip || !isIP(ip)) return reply(503, { error: 'We could not securely process your request. Please try again later.' });
  let body;
  try { body = await readBody(request); } catch (error) { return reply(error instanceof RangeError ? 413 : 400, { error: error instanceof RangeError ? 'The request is too large.' : 'Invalid request. Please check the form.' }); }
  if (!body || typeof body !== 'object' || Array.isArray(body)) return reply(400, { error: 'Invalid request. Please check the form.' });
  const email = normalizeEmail(body.email);
  if (!email) return reply(400, { error: 'Please enter a valid email address.' });
  const name=v=>typeof v==='string'&&v.trim().length>=1&&v.trim().length<=80&&!/[<>\x00-\x1f]/.test(v)?v.trim().replace(/\s+/g,' '):null;
  const first=name(body.first_name),surname=name(body.surname),phone=normalizePhone(body.phone,body.phone_country);
  if(!first||!surname)return reply(400,{error:'Enter your name and surname.'});
  if(!phone)return reply(400,{error:'Enter a valid cell phone number and country code.'});
  if(!['male','female'].includes(body.gender))return reply(400,{error:'Choose male or female.'});
  if (body.consent !== true) return reply(400, { error: 'Please agree to receive launch notifications.' });
  if (!['android', 'huawei', 'ios', 'any'].includes(body.platform)) return reply(400, { error: 'Please select a valid platform.' });
  if (body.website !== undefined && body.website !== '') return reply(400, { error: 'We could not accept this request.' });
  const hash = createHmac('sha256', salt).update(ip).digest('hex');
  try {
    const result = await fetcher(`${PROJECT_URL}/rest/v1/rpc/bible_diaries_join_waitlist_v2`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', apikey: secret, Authorization: `Bearer ${secret}` },
      body: JSON.stringify({ p_email: email, p_platform: body.platform, p_consent: true, p_ip_hash: hash,p_first_name:first,p_surname:surname,p_phone:phone.number,p_phone_country:phone.country,p_gender:body.gender }),
      cache: 'no-store', signal: AbortSignal.timeout(8000)
    });
    if (!result.ok) return reply(503, { error: 'We could not confirm your request. Please try again later.' });
    const outcome = await result.json();
    if (outcome === 'rate_limited') return reply(429, { error: 'Too many requests. Please wait 15 minutes and try again.' });
    if (duplicateMessages.has(outcome)) return reply(409, { error: duplicateMessages.get(outcome) });
    if (outcome !== 'accepted') return reply(503, { error: 'We could not confirm your request. Please try again later.' });
    try { onAccepted(); } catch { /* A recorded request stays successful; durable mail is retried separately. */ }
    return reply(200, { success: true, message: 'Your launch-notification request is recorded.' });
  } catch { return reply(503, { error: 'We could not confirm your request. Please try again later.' }); }
}
