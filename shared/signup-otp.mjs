export const normalizeSignupCode = (value) => typeof value === 'string' ? value.replace(/\s/g, '') : '';
// Supabase projects can issue email codes of 6–10 digits. Auth checks the full token.
export const validSignupCode = (value) => /^\d{6,10}$/.test(normalizeSignupCode(value));

// Keep the signup field in sync with the hosted Supabase email OTP length.
export const SIGNUP_CODE_LENGTH = 8;

export function readSignupCodeInput(value) {
  const digits = normalizeSignupCode(value).replace(/[^0-9]/g, '');
  return { digits, complete: digits.length === SIGNUP_CODE_LENGTH };
}

export async function confirmSignupCode(auth, email, code) {
  const address = email.trim().toLowerCase();
  const token = normalizeSignupCode(code);
  if (!/^\S+@\S+\.\S+$/.test(address) || !validSignupCode(token)) return null;
  const { data, error } = await auth.verifyOtp({ email: address, token, type: 'email' });
  if (error && (error.name === 'AuthRetryableFetchError' || error.status === 429 || error.status >= 500)) throw error;
  return !error && data?.session && data?.user?.email_confirmed_at ? data.user : null;
}

export async function verifySignupCode(auth, email, code) {
  return Boolean(await confirmSignupCode(auth, email, code));
}
