import {createHmac} from 'node:crypto';
import {isIP} from 'node:net';
import {waitlistEnabled} from './deployment.mjs';
import {normalizeEmail, PROJECT_URL, readBody} from './waitlist.mjs';

import {supportTopics} from './support-topics.mjs';

function reply(status, body) {
  return Response.json(body, {
    status,
    headers: {'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff'},
  });
}

export async function handleSupport(request, {env=process.env, fetcher=fetch}={}) {
  const unavailable = () => reply(503, {error: 'We couldn’t send your message. Please try again in a few minutes.'});
  if (!waitlistEnabled(env)) return reply(404, {error: 'Use the Bible Diaries support page.'});
  const recipient = normalizeEmail(env.SUPPORT_CONTACT_TO);
  const sender = normalizeEmail(env.WAITLIST_MAIL_FROM);
  if (!recipient || !sender?.endsWith('@news.biblediaries.co.za') || !env.RESEND_API_KEY
      || env.SUPABASE_URL !== PROJECT_URL || !env.SUPABASE_SERVICE_ROLE_KEY
      || !env.WAITLIST_RATE_LIMIT_SALT || env.WAITLIST_RATE_LIMIT_SALT.length < 32
      || !env.WAITLIST_TRUSTED_IP_HEADER || !/^[a-z0-9-]+$/i.test(env.WAITLIST_TRUSTED_IP_HEADER)) return unavailable();
  let origin;
  try { origin = new URL(env.SITE_URL).origin; } catch { return unavailable(); }
  if (request.headers.get('origin') !== origin) return reply(403, {error: 'Please use the Bible Diaries contact form.'});
  if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type') || '')) return reply(415, {error: 'Invalid request format.'});
  const ip = request.headers.get(env.WAITLIST_TRUSTED_IP_HEADER)?.trim();
  if (!ip || !isIP(ip)) return unavailable();

  let body;
  try { body = await readBody(request, 8192); }
  catch (error) {
    return reply(error instanceof RangeError ? 413 : 400, {error: 'This message could not be read. Please check the form.'});
  }
  if (!body || typeof body !== 'object' || Array.isArray(body) || (body.website !== undefined && body.website !== ''))
    return reply(400, {error: 'Please check the form and try again.'});
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  const email = normalizeEmail(body.email);
  const message = typeof body.message === 'string' ? body.message.trim() : '';
  if (!name || name.length > 80 || /[\x00-\x1f\x7f]/.test(name) || !email
      || typeof body.topic !== 'string' || !Object.hasOwn(supportTopics, body.topic) || message.length < 10 || message.length > 1500
      || /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(message))
    return reply(400, {error: 'Enter your name, a valid email, a topic, and a message of 10 to 1,500 characters.'});
  const ipHash = createHmac('sha256', env.WAITLIST_RATE_LIMIT_SALT).update('support:' + ip).digest('hex');
  try {
    const budget = await fetcher(`${PROJECT_URL}/rest/v1/rpc/bible_diaries_claim_support_attempt`, {
      method: 'POST',
      headers: {'Content-Type': 'application/json', apikey: env.SUPABASE_SERVICE_ROLE_KEY, Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`},
      body: JSON.stringify({p_ip_hash: ipHash}), signal: AbortSignal.timeout(5000), cache: 'no-store',
    });
    if (!budget.ok) return unavailable();
    const allowed = await budget.json();
    if (allowed === false) return reply(429, {error: 'The form is receiving too many messages. Please try again later.'});
    if (allowed !== true) return unavailable();
    const subject = supportTopics[body.topic];
    const sent = await fetcher('https://api.resend.com/emails', {
      method: 'POST',
      headers: {Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json'},
      body: JSON.stringify({
        from: `Bible Diaries Support <${sender}>`, to: [recipient], reply_to: email,
        subject: `Bible Diaries support: ${subject}`,
        text: `Name: ${name}\nReply email (provided by visitor): ${email}\nTopic: ${subject}\n\n${message}`,
      }),
      signal: AbortSignal.timeout(8000),
    });
    if (!sent.ok || typeof (await sent.json()).id !== 'string') return unavailable();
    return reply(200, {success: true});
  } catch {
    return unavailable();
  }
}
