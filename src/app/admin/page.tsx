import { redirect } from 'next/navigation';
import { checkSuperAdminSession } from '@/lib/superAdminAuth';

export const dynamic = 'force-dynamic';

export default async function AdminRedirectPage() {
  const sessionCheck = await checkSuperAdminSession();
  if (!sessionCheck.ok && sessionCheck.reason === 'UNAUTHENTICATED') {
    redirect('/login?redirect=/super-admin');
  }
  redirect('/super-admin');
}
