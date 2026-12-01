export const normalizeSignupCode = (value) => typeof value === 'string' ? value.replace(/\s/g, '') : '';
// Supabase projects can issue email codes of 6–10 digits. Auth checks the full token.
export const validSignupCode = (value) => /^\d{6,10}$/.test(normalizeSignupCode(value));

export async function verifySignupCode(auth, email, code) {
  const address = email.trim().toLowerCase();
  const token = normalizeSignupCode(code);
  if (!/^\S+@\S+\.\S+$/.test(address) || !validSignupCode(token)) return false;
  const { data, error } = await auth.verifyOtp({ email: address, token, type: 'email' });
  return !error && Boolean(data?.session && data?.user?.email_confirmed_at);
}
