import {cookies} from 'next/headers';
import {redirect,notFound} from 'next/navigation';
import {adminEnabled} from '../../../lib/deployment.mjs';
import {adminSessionFromCookie,adminCookieName,getAdminUser} from '../../../lib/admin.mjs';
import AdminDashboard from '../../../components/AdminDashboard';
export default async function Page(){if(!adminEnabled())notFound();const user=await getAdminUser(adminSessionFromCookie((await cookies()).get(adminCookieName())?.value));if(!user)redirect('/admin/login');return <main id="main" className="wrap admin-page"><AdminDashboard email={user.email}/></main>;}
