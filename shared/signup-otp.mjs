export const normalizeSignupCode = (value) => typeof value === 'string' ? value.replace(/\s/g, '') : '';
// Supabase projects can issue email codes of 6–10 digits. Auth checks the full token.
export const validSignupCode = (value) => /^\d{6,10}$/.test(normalizeSignupCode(value));

export async function confirmSignupCode(auth, email, code) {
  const address = email.trim().toLowerCase();
  const token = normalizeSignupCode(code);
  if (!/^\S+@\S+\.\S+$/.test(address) || !validSignupCode(token)) return null;
  const { data, error } = await auth.verifyOtp({ email: address, token, type: 'email' });
  return !error && data?.session && data?.user?.email_confirmed_at ? data.user : null;
}

export async function verifySignupCode(auth, email, code) {
  return Boolean(await confirmSignupCode(auth, email, code));
}
