export const normalizeSignupCode = (value) => typeof value === 'string' ? value.replace(/\s/g, '') : '';
export const validSignupCode = (value) => /^\d{6}$/.test(normalizeSignupCode(value));

export async function verifySignupCode(auth, email, code) {
  const address = email.trim().toLowerCase();
  const token = normalizeSignupCode(code);
  if (!/^\S+@\S+\.\S+$/.test(address) || !validSignupCode(token)) return false;
  const { data, error } = await auth.verifyOtp({ email: address, token, type: 'email' });
  return !error && Boolean(data?.session && data?.user?.email_confirmed_at);
}
