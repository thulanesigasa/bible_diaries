"use client";
import { useRef, useState } from "react";
export default function AdminLogin({ configured, moderation = false }) {
  const pending = useRef(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [email, setEmail] = useState("");
  const [codeRequested, setCodeRequested] = useState(false);
  async function sendCode() {
    if (pending.current || !configured) return;
    pending.current = true;
    setBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/admin/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "send-code", email }),
        signal: AbortSignal.timeout(15000),
      });
      const result = await response.json();
      if (!response.ok || result.requested !== true)
        throw new Error(result.error || "Could not request a code.");
      setCodeRequested(true);
      setMessage("If this is the approved admin address, check your inbox for a new sign-in code.");
    } catch (error) {
      setMessage(error.message || "Could not request a code. Try again shortly.");
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  async function submit(event) {
    event.preventDefault();
    if (!moderation && !codeRequested) return sendCode();
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setMessage("");
    const form = event.currentTarget;
    const data = new FormData(form);
    try {
      const response = await fetch(
        moderation ? "/api/moderation/login" : "/api/admin/login",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            email: data.get("email"),
            ...(moderation
              ? { password: data.get("password"), code: data.get("code") }
              : { emailCode: String(data.get("emailCode") || "").replace(/\s/g, "") }),
          }),
          signal: AbortSignal.timeout(30000),
        },
      );
      const result = await response.json();
      if (!response.ok || result.success !== true)
        throw new Error(result.error || "Unable to sign in. Please try again.");
      form.reset();
      window.location.assign(
        moderation ? "/admin/moderation" : "/admin/waitlist",
      );
    } catch (error) {
      setMessage(
        error.name === "TimeoutError"
          ? "Sign-in timed out. Please try again."
          : error.message || "Sign-in is temporarily unavailable.",
      );
    } finally {
      const password = form.elements.namedItem("password");
      if (password) password.value = "";
      pending.current = false;
      setBusy(false);
    }
  }
  return (
    <form className="admin-login-form" method="post" action={moderation ? "/api/moderation/login" : "/api/admin/login"} onSubmit={submit} aria-busy={busy}>
      <h2>
        {moderation
          ? "Moderator sign-in"
          : "Waiting-list administrator sign-in"}
      </h2>
      <p>
        {moderation
          ? "Use an account explicitly assigned a Bible Diaries moderation role."
          : "Use your verified Bible Diaries waiting-list administrator account."}
      </p>
      {!configured && (
        <p className="admin-notice" role="status">
          Admin sign-in needs server configuration before it can be used.
          Contact the site owner.
        </p>
      )}
      <label htmlFor="admin-email">Email address</label>
      <input
        name="email"
        id="admin-email"
        type="email"
        autoComplete="username"
        maxLength={254}
        value={email}
        onChange={(event) => {
          setEmail(event.target.value);
          setCodeRequested(false);
          setMessage("");
        }}
        required
        disabled={!configured || busy}
      />
      {moderation && <><label htmlFor="admin-password">Password</label>
      <input
        name="password"
        id="admin-password"
        type="password"
        autoComplete="current-password"
        maxLength={1024}
        required
        disabled={!configured || busy}
      />
      </>}
      {!moderation && codeRequested && <>
        <label htmlFor="admin-email-code">Code from your email</label>
        <input id="admin-email-code" name="emailCode" inputMode="numeric"
          autoComplete="one-time-code" maxLength={24} required disabled={busy} />
        <button type="button" onClick={sendCode} disabled={busy}>Send a fresh code</button>
      </>}
      {moderation && <>
      <label htmlFor="admin-code">Authenticator code</label>
      <input
        name="code"
        id="admin-code"
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern="[0-9]{6}"
        maxLength={6}
        required
        disabled={!configured || busy}
      />
      </>}
      <button type="submit" className="button" disabled={!configured || busy}>
        {busy ? "Working…" : !moderation && !codeRequested ? "Email me a code" : "Sign in securely"}{" "}
        <span aria-hidden="true">↗</span>
      </button>
      <p role="alert" className="admin-error">
        {message}
      </p>
      <p className="fineprint">
        {moderation
          ? "A verified authenticator is required. Enrol it in app Settings → Security first."
          : "Use the code from your latest email. Access is limited to the approved administrator."}{" "}
        Sessions expire automatically. For account help,
        contact <a href="https://waiting.biblediaries.co.za/support#contact">support</a>.
      </p>
    </form>
  );
}
