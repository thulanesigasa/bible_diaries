'use client';
import {useRef, useState} from 'react';
import {supportTopics} from '../lib/support-topics.mjs';

export default function ContactForm() {
  const [status, setStatus] = useState({kind: '', message: ''});
  const sending = useRef(false);
  async function submit(event) {
    event.preventDefault();
    if (sending.current) return;
    const form = event.currentTarget;
    const body = Object.fromEntries(new FormData(form));
    sending.current = true;
    setStatus({kind: 'loading', message: ''});
    try {
      const response = await fetch('/api/support', {
        method: 'POST', headers: {'Content-Type': 'application/json'},
        body: JSON.stringify(body), signal: AbortSignal.timeout(15000),
      });
      const result = await response.json();
      if (!response.ok || result.success !== true) throw new Error(result.error || 'We couldn’t send your message.');
      form.reset();
      setStatus({kind: 'success', message: 'Your message was sent to Bible Diaries support. If we need to reply, we’ll use the email you provided.'});
    } catch (error) {
      setStatus({kind: 'error', message: error.name === 'TimeoutError'
        ? 'We couldn’t confirm that your message was sent. Please wait a few minutes before trying again.'
        : error.message || 'We couldn’t send your message. Please try again.'});
    } finally { sending.current = false; }
  }
  const busy = status.kind === 'loading';
  return <form className="contact-form" id="contact" method="post" action="/api/support" onSubmit={submit} aria-labelledby="contact-title" aria-busy={busy}>
    <h2 id="contact-title">Send us a message</h2>
    <p>For a missing confirmation or an unsubscribe request, use the email address you signed up with. Leave out passwords, one-time codes and payment details.</p>
    <fieldset disabled={busy}>
      <div className="contact-fields">
        <div><label htmlFor="contact-name">Your name</label><input id="contact-name" name="name" autoComplete="name" maxLength={80} required/></div>
        <div><label htmlFor="contact-email">Your email</label><input id="contact-email" name="email" type="email" autoComplete="email" maxLength={254} required/></div>
      </div>
      <label htmlFor="contact-topic">How can we help?</label>
      <select id="contact-topic" name="topic" defaultValue="" required>
        <option value="" disabled>Select a topic</option>
        {Object.entries(supportTopics).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select>
      <label htmlFor="contact-message">Your message</label>
      <textarea id="contact-message" name="message" minLength={10} maxLength={1500} rows={5} required/>
      <div className="honeypot" aria-hidden="true"><label htmlFor="contact-website">Leave this empty</label><input id="contact-website" name="website" tabIndex={-1} autoComplete="off"/></div>
      <button className="button" type="submit">{busy ? 'Sending…' : 'Send message'}</button>
    </fieldset>
    <p className={`form-message ${status.kind}`} role={status.kind === 'error' ? 'alert' : 'status'}>{status.message}</p>
    <p className="fineprint">Your details go to T.S Industries to handle your request. See the <a href="/privacy">privacy policy</a>.</p>
  </form>;
}
