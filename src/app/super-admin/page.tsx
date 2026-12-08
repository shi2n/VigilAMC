import React from 'react';
import { checkSuperAdminSession } from '@/lib/superAdminAuth';
import { SuperAdminDashboardClient } from '@/components/super-admin/SuperAdminDashboardClient';
import { SuperAdminLoginClient } from '@/components/super-admin/SuperAdminLoginClient';

export const dynamic = 'force-dynamic';

export default async function SuperAdminPage() {
  const sessionCheck = await checkSuperAdminSession();

  if (!sessionCheck.ok) {
    // Dedicated isolated 2FA login screen — zero admin data or emails shipped
    return <SuperAdminLoginClient />;
  }

  return <SuperAdminDashboardClient currentAdmin={sessionCheck.context.admin} />;
}
