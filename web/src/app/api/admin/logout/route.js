import { cookies } from 'next/headers';
import { adminSessionFromCookie, handleAdminLogout, adminCookieName } from '../../../../lib/admin.mjs';
export const runtime = 'nodejs';
export async function POST(request) { return handleAdminLogout(request, adminSessionFromCookie((await cookies()).get(adminCookieName())?.value)); }
