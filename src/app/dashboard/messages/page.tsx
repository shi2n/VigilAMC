'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { AdminSidebar, type AdminNavTab } from '@/components/admin/AdminSidebar';
import { getAdminDictionary } from '@/lib/i18n/admin';
import {
  AgencyMessagesPanel,
  readCachedAgencyThreads,
} from '@/components/messaging/AgencyMessagesPanel';

export default function DashboardMessagesPage() {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);

  const initialCache = useMemo(() => readCachedAgencyThreads(), []);

  const [currentLanguage, setCurrentLanguage] = useState<string>('en');
  const adminT = useMemo(() => getAdminDictionary(currentLanguage), [currentLanguage]);

  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [orgName, setOrgName] = useState<string>(initialCache?.organizationName || '');
  const [userProfile, setUserProfile] = useState<any>(initialCache?.profile || null);
  const [userEmail, setUserEmail] = useState<string>(initialCache?.profile?.email || '');
  const [totalUnread, setTotalUnread] = useState<number>(initialCache?.totalUnread ?? 0);

  useEffect(() => {
    document.documentElement.classList.remove('dark');
    try {
      const saved = localStorage.getItem('vigilamc_admin_language');
      if (saved) setCurrentLanguage(saved);
    } catch {}
  }, []);

  const handleMetaLoaded = useCallback(
    (meta: {
      organizationId: string;
      organizationName: string;
      profile?: {
        id: string;
        fullName: string;
        email: string;
        role: string;
        preferredLanguage?: string;
      };
    }) => {
      if (meta.organizationName) setOrgName(meta.organizationName);
      if (meta.profile) {
        setUserProfile(meta.profile);
        setUserEmail(meta.profile.email || '');
        try {
          const stored = localStorage.getItem('vigilamc_admin_language');
          if (!stored && meta.profile.preferredLanguage) {
            setCurrentLanguage(meta.profile.preferredLanguage);
          }
        } catch {}
      }
    },
    []
  );

  const handleSelectTab = useCallback(
    (tab: AdminNavTab) => {
      if (tab === 'MESSAGES') return;
      router.push(`/dashboard?tab=${encodeURIComponent(tab)}`);
    },
    [router]
  );

  const handleLogout = async () => {
    try {
      await supabase.auth.signOut();
    } catch {}
    router.replace('/login');
  };

  return (
    <div className="flex h-screen w-full overflow-hidden bg-[#FFF8F2] text-[#1C1917]">
      <AdminSidebar
        activeTab="MESSAGES"
        onSelectTab={handleSelectTab}
        isMobileOpen={mobileSidebarOpen}
        onCloseMobile={() => setMobileSidebarOpen(false)}
        company={{ name: orgName || 'VigilAMC' }}
        userEmail={userEmail}
        userProfile={userProfile}
        onLogout={handleLogout}
        unreadMessagesCount={totalUnread}
        currentLanguage={currentLanguage}
        t={adminT}
      />

      <main className="flex-1 min-w-0 h-full flex flex-col bg-white">
        <AgencyMessagesPanel
          embedded={false}
          language={currentLanguage}
          onOpenMobileSidebar={() => setMobileSidebarOpen(true)}
          onUnreadCountChange={setTotalUnread}
          onMetaLoaded={handleMetaLoaded}
        />
      </main>
    </div>
  );
}
