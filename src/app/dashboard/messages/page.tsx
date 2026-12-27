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
import { PlanFeatureGate } from '@/components/admin/PlanFeatureGate';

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
  const [planCheckDone, setPlanCheckDone] = useState<boolean>(false);
  const [messagingAllowed, setMessagingAllowed] = useState<boolean>(false);
  const [planMeta, setPlanMeta] = useState<{
    planName: string;
    effectiveStatus: string;
    isActive: boolean;
  }>({ planName: 'Basic', effectiveStatus: 'ACTIVE', isActive: true });

  useEffect(() => {
    document.documentElement.classList.remove('dark');
    try {
      const saved = localStorage.getItem('vigilamc_admin_language');
      if (saved) setCurrentLanguage(saved);
    } catch {}

    let active = true;
    fetch('/api/admin/subscription', { credentials: 'include', cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (!active) return;
        if (json) {
          setMessagingAllowed(Boolean(json.permissions?.messagingIncluded));
          setPlanMeta({
            planName: json.plan?.name || 'Basic',
            effectiveStatus: json.subscription?.effectiveStatus || json.subscription?.status || 'ACTIVE',
            isActive: json.subscription?.isActive !== false,
          });
        }
      })
      .catch(() => {})
      .finally(() => {
        if (active) setPlanCheckDone(true);
      });

    return () => {
      active = false;
    };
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
    <div className="dashboard-liquid-glass dashboard-liquid-canvas flex h-screen w-full overflow-hidden text-[#1C1917]">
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
        lockedTabs={
          planCheckDone && !messagingAllowed
            ? { MESSAGES: !planMeta.isActive ? 'Locked' : 'Pro' }
            : undefined
        }
        currentLanguage={currentLanguage}
        t={adminT}
      />

      <main className="flex-1 min-w-0 h-full flex flex-col overflow-y-auto p-4 sm:p-6">
        {!planCheckDone ? (
          <div className="flex-1 flex items-center justify-center text-xs font-semibold text-[#44403C]">
            Checking subscription entitlements...
          </div>
        ) : messagingAllowed ? (
          <AgencyMessagesPanel
            embedded={false}
            language={currentLanguage}
            onOpenMobileSidebar={() => setMobileSidebarOpen(true)}
            onUnreadCountChange={setTotalUnread}
            onMetaLoaded={handleMetaLoaded}
          />
        ) : (
          <PlanFeatureGate
            featureName="In-App Team Messaging"
            description="Coordinate directly with field technicians, share inspection photos, and broadcast site updates inside VigilAMC."
            requiredTierLabel="Pro or Max"
            currentPlanName={planMeta.planName}
            subscriptionStatus={planMeta.effectiveStatus}
            isSubscriptionInactive={!planMeta.isActive}
            onManageSubscription={() => router.push('/dashboard?tab=SETTINGS')}
          />
        )}
      </main>
    </div>
  );
}
