import React from 'react';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ShieldAlert, ArrowLeft, LogIn } from 'lucide-react';
import { checkSuperAdminSession } from '@/lib/superAdminAuth';
import { SuperAdminDashboardClient } from '@/components/super-admin/SuperAdminDashboardClient';

export const dynamic = 'force-dynamic';

export default async function SuperAdminPage() {
  const sessionCheck = await checkSuperAdminSession();

  if (!sessionCheck.ok) {
    if (sessionCheck.reason === 'UNAUTHENTICATED') {
      redirect('/login?redirect=/super-admin');
    }

    // Authenticated user without SUPER_ADMIN role — server-side 403 UI (zero admin data shipped)
    return (
      <div className="min-h-screen bg-[#FFF8F2] flex items-center justify-center p-4">
        <div className="w-full max-w-md rounded-2xl bg-white border border-[#FED7AA] shadow-lg p-7 text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-red-50 border border-red-200 text-[#DC2626] flex items-center justify-center mx-auto">
            <ShieldAlert className="w-6 h-6" />
          </div>
          <div className="space-y-1.5">
            <span className="inline-block px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-red-50 text-[#DC2626] border border-red-200">
              403 Forbidden
            </span>
            <h1 className="text-xl font-black text-[#1C1917]">
              Super Admin Access Required
            </h1>
            <p className="text-xs text-[#44403C] leading-relaxed">
              {sessionCheck.email
                ? `Your account (${sessionCheck.email}) does not have SUPER_ADMIN privileges.`
                : 'Your current account does not have SUPER_ADMIN privileges.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
            <Link
              href="/dashboard"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#EA580C] hover:bg-[#C2410C] text-white text-xs font-bold transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Back to Workspace
            </Link>
            <Link
              href="/login"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white border border-[#1C1917]/15 hover:bg-[#FFF0E6] text-[#1C1917] text-xs font-semibold transition-colors"
            >
              <LogIn className="w-3.5 h-3.5" />
              Switch Account
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return <SuperAdminDashboardClient currentAdmin={sessionCheck.context.admin} />;
}
