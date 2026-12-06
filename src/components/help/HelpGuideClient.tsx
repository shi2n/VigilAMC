'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  Bell,
  BookOpen,
  Building2,
  CheckCircle2,
  ChevronDown,
  CreditCard,
  GitBranch,
  HelpCircle,
  LifeBuoy,
  Lightbulb,
  Mail,
  Search,
  Settings,
  Shield,
  Sliders,
  Smartphone,
  Sparkles,
  Users,
  Wrench,
  X,
  ZoomIn,
  Monitor,
} from 'lucide-react';
import {
  AGENCY_ADMIN_ITEMS,
  ALL_HELP_ITEMS,
  HelpAccordionItem,
  HelpScreenshot,
  TECHNICIAN_ITEMS,
  TROUBLESHOOTING_ITEMS,
  WORKFLOW_STEPS,
} from '@/lib/helpGuideData';
import { SITE_CONFIG } from '@/lib/siteConfig';

type RoleFilter = 'all' | 'agency-admin' | 'technician' | 'troubleshooting';

const QUICK_JUMP_PILLS: Array<{
  id: string;
  label: string;
  targetRole: RoleFilter;
  icon: typeof Building2;
}> = [
  { id: 'agency-admin', label: 'Agency Admin Guide', targetRole: 'all', icon: Building2 },
  { id: 'technician', label: 'Technician Guide', targetRole: 'all', icon: Smartphone },
  { id: 'workflows', label: 'How Workflows Connect', targetRole: 'all', icon: GitBranch },
  { id: 'troubleshooting', label: 'Troubleshooting & FAQs', targetRole: 'all', icon: LifeBuoy },
];

const ITEM_ICONS: Record<string, typeof Building2> = {
  'admin-profile-branding': Building2,
  'admin-team-roles': Users,
  'admin-categories-pricing-slas': Sliders,
  'admin-dispatch-automation': Sparkles,
  'admin-billing-payouts-integrations': CreditCard,
  'tech-profile-skills': Wrench,
  'tech-availability-schedule': Settings,
  'tech-notifications': Bell,
  'tech-security-device': Shield,
  'faq-not-receiving-jobs': HelpCircle,
  'faq-settings-locked': Shield,
  'faq-changes-not-saving': Settings,
  'faq-offline-sync-gps': Smartphone,
};

function matchesSearchQuery(item: HelpAccordionItem, normalizedQuery: string): boolean {
  if (!normalizedQuery) return true;
  const haystack = [
    item.title,
    item.badge,
    item.settingPath,
    item.summary,
    item.tip || '',
    ...item.details,
    ...item.keywords,
  ]
    .join(' ')
    .toLowerCase();

  return normalizedQuery
    .split(/\s+/)
    .filter(Boolean)
    .every((token) => haystack.includes(token));
}

export function HelpGuideClient() {
  const searchParams = useSearchParams();
  const [searchQuery, setSearchQuery] = useState('');
  const [activeRoleTab, setActiveRoleTab] = useState<RoleFilter>('all');
  const [activeAnchor, setActiveAnchor] = useState<string>('agency-admin');
  const [openItemIds, setOpenItemIds] = useState<Record<string, boolean>>({
    'admin-profile-branding': true,
    'tech-profile-skills': true,
    'faq-not-receiving-jobs': true,
  });
  const [lightboxImage, setLightboxImage] = useState<HelpScreenshot | null>(null);

  useEffect(() => {
    if (!lightboxImage) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setLightboxImage(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lightboxImage]);

  const fromParam = (searchParams.get('from') || '').toLowerCase();
  const sectionParam = (searchParams.get('section') || '').toLowerCase();

  const [inferredContext, setInferredContext] = useState<'admin' | 'technician' | 'general'>(() => {
    if (fromParam === 'admin' || fromParam === 'agency') return 'admin';
    if (fromParam === 'technician' || fromParam === 'tech') return 'technician';
    return 'general';
  });

  const scrollToSection = (sectionId: string) => {
    if (typeof window === 'undefined') return;
    const el = document.getElementById(sectionId);
    if (!el) return;
    el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const resolveInitialTarget = () => {
      const rawHash = window.location.hash.replace(/^#/, '').toLowerCase();
      const target = rawHash || sectionParam;

      if (fromParam === 'admin' || fromParam === 'agency' || rawHash === 'agency-admin') {
        setInferredContext('admin');
      } else if (fromParam === 'technician' || fromParam === 'tech' || rawHash === 'technician') {
        setInferredContext('technician');
      } else if (document.referrer) {
        try {
          const refPath = new URL(document.referrer).pathname;
          if (refPath.startsWith('/dashboard')) {
            setInferredContext('admin');
          } else if (refPath.startsWith('/technician')) {
            setInferredContext('technician');
          }
        } catch {
          // Ignore malformed referrer URLs
        }
      }

      if (
        target === 'agency-admin' ||
        target === 'technician' ||
        target === 'workflows' ||
        target === 'troubleshooting'
      ) {
        setActiveAnchor(target);
        setActiveRoleTab('all');

        if (target === 'agency-admin') {
          setOpenItemIds((prev) => ({ ...prev, 'admin-profile-branding': true }));
        } else if (target === 'technician') {
          setOpenItemIds((prev) => ({ ...prev, 'tech-profile-skills': true }));
        } else if (target === 'troubleshooting') {
          setOpenItemIds((prev) => ({
            ...prev,
            'faq-not-receiving-jobs': true,
            'faq-settings-locked': true,
            'faq-changes-not-saving': true,
          }));
        }

        window.requestAnimationFrame(() => {
          setTimeout(() => {
            scrollToSection(target);
          }, 80);
        });
      }
    };

    resolveInitialTarget();
    window.addEventListener('hashchange', resolveInitialTarget);
    return () => window.removeEventListener('hashchange', resolveInitialTarget);
  }, [fromParam, sectionParam]);

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const isSearching = normalizedQuery.length > 0;

  const filteredAdminItems = useMemo(
    () => AGENCY_ADMIN_ITEMS.filter((item) => matchesSearchQuery(item, normalizedQuery)),
    [normalizedQuery]
  );

  const filteredTechItems = useMemo(
    () => TECHNICIAN_ITEMS.filter((item) => matchesSearchQuery(item, normalizedQuery)),
    [normalizedQuery]
  );

  const filteredFaqItems = useMemo(
    () => TROUBLESHOOTING_ITEMS.filter((item) => matchesSearchQuery(item, normalizedQuery)),
    [normalizedQuery]
  );

  const workflowMatchesSearch = useMemo(() => {
    if (!normalizedQuery) return true;
    const workflowHaystack = WORKFLOW_STEPS.map(
      (s) => `${s.role} ${s.title} ${s.description} ${s.highlights.join(' ')}`
    )
      .join(' ')
      .toLowerCase();
    return normalizedQuery
      .split(/\s+/)
      .filter(Boolean)
      .every((token) => workflowHaystack.includes(token));
  }, [normalizedQuery]);

  const totalMatches =
    filteredAdminItems.length + filteredTechItems.length + filteredFaqItems.length;

  const showAdminSection =
    (activeRoleTab === 'all' || activeRoleTab === 'agency-admin') &&
    (!isSearching || filteredAdminItems.length > 0);
  const showTechSection =
    (activeRoleTab === 'all' || activeRoleTab === 'technician') &&
    (!isSearching || filteredTechItems.length > 0);
  const showWorkflowSection =
    activeRoleTab === 'all' && (!isSearching || workflowMatchesSearch);
  const showFaqSection =
    (activeRoleTab === 'all' || activeRoleTab === 'troubleshooting') &&
    (!isSearching || filteredFaqItems.length > 0);

  const hasAnyVisibleSection =
    showAdminSection || showTechSection || showWorkflowSection || showFaqSection;

  const toggleItem = (id: string) => {
    setOpenItemIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const setSectionExpanded = (items: HelpAccordionItem[], expanded: boolean) => {
    setOpenItemIds((prev) => {
      const next = { ...prev };
      for (const item of items) {
        next[item.id] = expanded;
      }
      return next;
    });
  };

  const areAllExpanded = (items: HelpAccordionItem[]) =>
    items.length > 0 && items.every((item) => Boolean(openItemIds[item.id]));

  const handleQuickJump = (sectionId: string) => {
    setActiveAnchor(sectionId);
    setActiveRoleTab('all');
    if (typeof window !== 'undefined') {
      window.history.replaceState(null, '', `#${sectionId}`);
      window.requestAnimationFrame(() => {
        scrollToSection(sectionId);
      });
    }
  };

  const renderAccordionList = (items: HelpAccordionItem[]) => (
    <div className="space-y-3">
      {items.map((item) => {
        const Icon = ITEM_ICONS[item.id] || HelpCircle;
        const isOpen = isSearching ? true : Boolean(openItemIds[item.id]);
        const panelId = `help-panel-${item.id}`;
        const buttonId = `help-trigger-${item.id}`;

        return (
          <article
            key={item.id}
            data-testid={`help-accordion-${item.id}`}
            className={`rounded-2xl border bg-white transition-all ${
              isOpen
                ? 'border-[#EA580C]/45 shadow-[0_14px_34px_-18px_rgba(234,88,12,0.22)]'
                : 'border-[#FED7AA]/85 shadow-xs hover:border-[#EA580C]/40'
            }`}
          >
            <h3 className="m-0">
              <button
                id={buttonId}
                type="button"
                aria-expanded={isOpen}
                aria-controls={panelId}
                onClick={() => toggleItem(item.id)}
                className="w-full px-5 py-4 sm:px-6 sm:py-5 text-left flex items-start justify-between gap-4 rounded-2xl focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#EA580C]"
              >
                <div className="flex items-start gap-3.5 min-w-0">
                  <div
                    className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 mt-0.5 transition-colors ${
                      isOpen
                        ? 'bg-[#EA580C] text-white shadow-xs'
                        : 'bg-[#FFF4EC] text-[#C2410C] border border-[#FED7AA]/80'
                    }`}
                  >
                    <Icon className="w-5 h-5" aria-hidden="true" />
                  </div>
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-display text-base sm:text-lg font-bold text-[#1C1917] leading-snug">
                        {item.title}
                      </span>
                      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#FFF4EC] text-[#C2410C] border border-[#FED7AA]">
                        {item.badge}
                      </span>
                    </div>
                    <p className="text-xs sm:text-sm text-[#44403C] leading-relaxed">
                      {item.summary}
                    </p>
                    <div className="text-[11px] font-semibold text-[#78716C] font-mono pt-0.5">
                      Path: {item.settingPath}
                    </div>
                  </div>
                </div>

                <span
                  className={`w-8 h-8 rounded-xl border flex items-center justify-center shrink-0 mt-1 transition-all ${
                    isOpen
                      ? 'bg-[#FFF4EC] border-[#EA580C]/40 text-[#C2410C] rotate-180'
                      : 'bg-[#FFF8F2] border-[#FED7AA] text-[#57534E]'
                  }`}
                  aria-hidden="true"
                >
                  <ChevronDown className="w-4 h-4" />
                </span>
              </button>
            </h3>

            {isOpen && (
              <div
                id={panelId}
                role="region"
                aria-labelledby={buttonId}
                className="px-5 pb-5 sm:px-6 sm:pb-6 pt-1 border-t border-[#FED7AA]/50 space-y-5"
              >
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 pt-3 items-start">
                  {/* Text guidance */}
                  <div className="lg:col-span-7 space-y-4">
                    <ul className="space-y-2.5">
                      {item.details.map((detail, idx) => (
                        <li
                          key={idx}
                          className="flex items-start gap-2.5 text-sm text-[#44403C] leading-relaxed"
                        >
                          <CheckCircle2
                            className="w-4 h-4 text-[#EA580C] shrink-0 mt-1"
                            aria-hidden="true"
                          />
                          <span>{detail}</span>
                        </li>
                      ))}
                    </ul>

                    {item.tip && (
                      <div className="p-3.5 rounded-xl bg-[#FFF8F2] border border-[#FED7AA] flex items-start gap-2.5 text-xs sm:text-sm text-[#1C1917]">
                        <Lightbulb
                          className="w-4 h-4 text-[#C2410C] shrink-0 mt-0.5"
                          aria-hidden="true"
                        />
                        <div>
                          <span className="font-bold text-[#9A3412]">Quick tip: </span>
                          <span className="text-[#44403C]">{item.tip}</span>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Real Product Screenshot Preview */}
                  <div className="lg:col-span-5">
                    <figure
                      data-testid={`help-screenshot-${item.id}`}
                      className="rounded-2xl bg-[#FFF8F2] border border-[#FED7AA] overflow-hidden shadow-xs group"
                    >
                      <div className="px-3 py-2 border-b border-[#FED7AA]/70 bg-white/80 flex items-center justify-between gap-2 text-[11px] font-bold text-[#57534E]">
                        <span className="inline-flex items-center gap-1.5 truncate">
                          {item.screenshot.orientation === 'mobile' ? (
                            <Smartphone className="w-3.5 h-3.5 text-[#EA580C] shrink-0" aria-hidden="true" />
                          ) : (
                            <Monitor className="w-3.5 h-3.5 text-[#EA580C] shrink-0" aria-hidden="true" />
                          )}
                          <span className="truncate">Real Screen Preview</span>
                        </span>
                        <button
                          type="button"
                          onClick={() => setLightboxImage(item.screenshot)}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#FFF4EC] hover:bg-[#FED7AA]/70 text-[#9A3412] transition-colors shrink-0"
                        >
                          <ZoomIn className="w-3 h-3" aria-hidden="true" />
                          <span>Enlarge</span>
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={() => setLightboxImage(item.screenshot)}
                        aria-label={`Enlarge screenshot: ${item.screenshot.caption}`}
                        className={`block w-full text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#EA580C] ${
                          item.screenshot.orientation === 'mobile'
                            ? 'p-4 flex justify-center bg-[#FFF8F2]'
                            : 'bg-white'
                        }`}
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={item.screenshot.src}
                          alt={item.screenshot.alt}
                          loading="lazy"
                          className={
                            item.screenshot.orientation === 'mobile'
                              ? 'w-full max-w-[215px] h-auto rounded-2xl border border-[#FED7AA] shadow-md transition-transform duration-200 group-hover:scale-[1.01]'
                              : 'w-full h-auto object-cover object-top transition-transform duration-200 group-hover:scale-[1.01]'
                          }
                        />
                      </button>

                      <figcaption className="px-3.5 py-2.5 text-[11px] text-[#57534E] leading-snug border-t border-[#FED7AA]/70 bg-white/85">
                        {item.screenshot.caption}
                      </figcaption>
                    </figure>
                  </div>
                </div>
              </div>
            )}
          </article>
        );
      })}
    </div>
  );

  return (
    <div className="w-full bg-[#FFFFFF] text-[#1C1917] overflow-x-clip">
      {/* Contextual Top Return Bar */}
      <div
        data-testid="help-contextual-topbar"
        className="w-full bg-[#FFF8F2] border-b border-[#FED7AA]/70"
      >
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs">
          {inferredContext === 'admin' ? (
            <Link
              href="/dashboard?tab=SETTINGS"
              data-testid="help-back-to-settings-link"
              className="inline-flex items-center gap-1.5 font-bold text-[#C2410C] hover:text-[#9A3412] min-h-[36px] px-2.5 py-1 rounded-lg hover:bg-[#FFF0E6] transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Back to Agency Admin Settings</span>
            </Link>
          ) : inferredContext === 'technician' ? (
            <Link
              href="/technician?tab=PROFILE"
              data-testid="help-back-to-settings-link"
              className="inline-flex items-center gap-1.5 font-bold text-[#C2410C] hover:text-[#9A3412] min-h-[36px] px-2.5 py-1 rounded-lg hover:bg-[#FFF0E6] transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Back to Technician Settings</span>
            </Link>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[#57534E] font-medium">Return to Settings:</span>
              <Link
                href="/dashboard?tab=SETTINGS"
                data-testid="help-back-to-admin-settings"
                className="inline-flex items-center gap-1 font-bold text-[#C2410C] hover:text-[#9A3412] px-2.5 py-1 rounded-lg bg-white border border-[#FED7AA] hover:bg-[#FFF0E6] transition-colors"
              >
                <ArrowLeft className="w-3 h-3" aria-hidden="true" />
                <span>Agency Settings</span>
              </Link>
              <Link
                href="/technician?tab=PROFILE"
                data-testid="help-back-to-tech-settings"
                className="inline-flex items-center gap-1 font-bold text-[#C2410C] hover:text-[#9A3412] px-2.5 py-1 rounded-lg bg-white border border-[#FED7AA] hover:bg-[#FFF0E6] transition-colors"
              >
                <ArrowLeft className="w-3 h-3" aria-hidden="true" />
                <span>Technician Settings</span>
              </Link>
            </div>
          )}

          <div className="text-[#57534E] font-medium hidden sm:flex items-center gap-1.5">
            <BookOpen className="w-3.5 h-3.5 text-[#EA580C]" aria-hidden="true" />
            <span>Self-Serve Workspace Documentation</span>
          </div>
        </div>
      </div>

      {/* Hero Header & Live Search */}
      <section
        aria-label="Help & Settings Guide Header"
        className="relative pt-10 pb-12 sm:pt-14 sm:pb-16 border-b border-[#FED7AA]/60 overflow-hidden"
        style={{
          background: 'linear-gradient(180deg, #FFFFFF 0%, #FFF8F2 100%)',
        }}
      >
        <div
          className="ember-glow-plane absolute -top-24 left-1/2 -translate-x-1/2 w-[560px] h-[280px] rounded-full opacity-70"
          aria-hidden="true"
        />

        <div className="relative max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#FFF4EC] border border-[#FED7AA] mb-5">
            <BookOpen className="w-4 h-4 text-[#EA580C]" aria-hidden="true" />
            <span className="text-xs font-bold text-[#C2410C]">
              Agency Admin &amp; Technician Documentation
            </span>
          </div>

          <h1 className="font-display text-3xl sm:text-5xl font-extrabold tracking-[-0.03em] text-[#1C1917] leading-[1.1] text-balance">
            Help &amp; Settings Guide
          </h1>

          <p className="mt-4 text-base sm:text-lg text-[#44403C] max-w-2xl mx-auto leading-relaxed">
            Everything you need to configure your workspace, manage dispatches, and troubleshoot
            common issues.
          </p>

          {/* Real-time Search Bar */}
          <div className="mt-7 max-w-2xl mx-auto">
            <div className="relative">
              <Search
                className="w-5 h-5 text-[#C2410C] absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                data-testid="help-search-input"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search settings, skill tags, SLAs, notifications, or errors..."
                aria-label="Search Help & Settings Guide"
                className="glass-input w-full pl-12 pr-11 py-3.5 rounded-2xl text-sm sm:text-base text-[#1C1917] placeholder:text-[#78716C] shadow-[0_14px_34px_-18px_rgba(28,25,23,0.18)]"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Clear search"
                  className="absolute right-3 top-1/2 -translate-y-1/2 w-8 h-8 rounded-xl bg-[#FFF4EC] hover:bg-[#FED7AA]/70 text-[#9A3412] flex items-center justify-center transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            {isSearching && (
              <div
                data-testid="help-search-count"
                className="mt-2.5 text-xs font-semibold text-[#57534E]"
              >
                Showing {totalMatches} matching {totalMatches === 1 ? 'topic' : 'topics'} for &quot;
                {searchQuery.trim()}&quot;
              </div>
            )}
          </div>

          {/* Quick-Jump Anchor Pills */}
          <nav
            aria-label="Quick jump sections"
            className="mt-6 flex flex-wrap items-center justify-center gap-2.5"
          >
            {QUICK_JUMP_PILLS.map((pill) => {
              const PillIcon = pill.icon;
              const isCurrent = activeAnchor === pill.id;
              return (
                <button
                  key={pill.id}
                  type="button"
                  data-testid={`quick-jump-${pill.id}`}
                  onClick={() => handleQuickJump(pill.id)}
                  className={`inline-flex items-center gap-1.5 min-h-[40px] px-4 py-2 rounded-full text-xs sm:text-sm font-bold border transition-all ${
                    isCurrent
                      ? 'bg-[#C2410C] text-white border-[#C2410C] shadow-sm'
                      : 'bg-white/90 text-[#44403C] border-[#FED7AA] hover:border-[#EA580C] hover:bg-[#FFF4EC] hover:text-[#9A3412]'
                  }`}
                >
                  <PillIcon
                    className={`w-3.5 h-3.5 ${isCurrent ? 'text-white' : 'text-[#EA580C]'}`}
                    aria-hidden="true"
                  />
                  <span>{pill.label}</span>
                </button>
              );
            })}
          </nav>
        </div>
      </section>

      {/* Role-Based Filter Bar */}
      <div className="bg-white border-b border-[#FED7AA]/60">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <div
            role="tablist"
            aria-label="Filter guide by role"
            className="flex items-center gap-2 overflow-x-auto pb-0.5 max-w-full"
          >
            {(
              [
                { id: 'all', label: 'All Guides', count: totalMatches },
                {
                  id: 'agency-admin',
                  label: 'Agency Admin Settings',
                  count: filteredAdminItems.length,
                },
                {
                  id: 'technician',
                  label: 'Technician Settings',
                  count: filteredTechItems.length,
                },
                {
                  id: 'troubleshooting',
                  label: 'Troubleshooting & FAQs',
                  count: filteredFaqItems.length,
                },
              ] as Array<{ id: RoleFilter; label: string; count: number }>
            ).map((tab) => {
              const active = activeRoleTab === tab.id;
              return (
                <button
                  key={tab.id}
                  role="tab"
                  type="button"
                  aria-selected={active}
                  data-testid={`role-tab-${tab.id}`}
                  onClick={() => setActiveRoleTab(tab.id)}
                  className={`inline-flex items-center gap-2 min-h-[40px] px-3.5 py-2 rounded-xl text-xs sm:text-sm font-bold whitespace-nowrap border transition-all ${
                    active
                      ? 'bg-[#FFF0E6] text-[#C2410C] border-[#EA580C]/50 shadow-xs'
                      : 'bg-white text-[#44403C] border-[#E7E5E4] hover:border-[#FED7AA] hover:bg-[#FFF8F2]'
                  }`}
                >
                  <span>{tab.label}</span>
                  <span
                    className={`px-1.5 py-0.5 rounded-md text-[11px] tabular-nums ${
                      active
                        ? 'bg-[#EA580C] text-white'
                        : 'bg-[#FFF4EC] text-[#9A3412]'
                    }`}
                  >
                    {tab.count}
                  </span>
                </button>
              );
            })}
          </div>

          <span className="text-xs text-[#78716C] hidden md:inline">
            {ALL_HELP_ITEMS.length} configuration topics
          </span>
        </div>
      </div>

      {/* Main Content Body */}
      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-14 space-y-14">
        {!hasAnyVisibleSection && (
          <div
            data-testid="help-empty-search"
            className="glass-panel-dense rounded-2xl p-8 sm:p-10 text-center border border-[#FED7AA] space-y-4"
          >
            <div className="w-12 h-12 rounded-2xl bg-[#FFF4EC] border border-[#FED7AA] text-[#C2410C] flex items-center justify-center mx-auto">
              <Search className="w-6 h-6" aria-hidden="true" />
            </div>
            <div className="space-y-1">
              <h2 className="font-display text-xl font-bold text-[#1C1917]">
                No matching guide topics found
              </h2>
              <p className="text-sm text-[#44403C] max-w-md mx-auto">
                Try searching for broader terms like branding, permissions, rate cards, skill tags,
                availability, notifications, or sync.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setActiveRoleTab('all');
              }}
              className="btn-flame inline-flex items-center justify-center gap-2 min-h-[44px] px-5 py-2.5 rounded-xl text-sm font-bold"
            >
              <span>Reset Search &amp; Filters</span>
            </button>
          </div>
        )}

        {/* =====================================================================
            SECTION 1: AGENCY ADMIN SETTINGS GUIDE
        ===================================================================== */}
        {showAdminSection && (
          <section
            id="agency-admin"
            data-testid="section-agency-admin"
            className="scroll-mt-24 space-y-5"
          >
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-4 border-b border-[#FED7AA]/70">
              <div className="space-y-1.5">
                <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#FFF4EC] border border-[#FED7AA] text-[11px] font-bold uppercase tracking-wider text-[#C2410C]">
                  <Building2 className="w-3.5 h-3.5 text-[#EA580C]" aria-hidden="true" />
                  <span>Section 1 · Agency Admin</span>
                </div>
                <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#1C1917] tracking-tight">
                  Agency Admin Settings Guide
                </h2>
                <p className="text-sm text-[#44403C] max-w-2xl">
                  Configure organization identity, staff permissions, service rate cards, dispatch
                  rules, and billing controls from the admin dashboard.
                </p>
              </div>

              {!isSearching && (
                <button
                  type="button"
                  onClick={() =>
                    setSectionExpanded(
                      filteredAdminItems,
                      !areAllExpanded(filteredAdminItems)
                    )
                  }
                  className="self-start sm:self-auto inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#FFF8F2] hover:bg-[#FFF0E6] border border-[#FED7AA] text-xs font-bold text-[#9A3412] transition-colors shrink-0"
                >
                  <span>
                    {areAllExpanded(filteredAdminItems) ? 'Collapse all' : 'Expand all'}
                  </span>
                </button>
              )}
            </div>

            {renderAccordionList(filteredAdminItems)}
          </section>
        )}

        {/* =====================================================================
            SECTION 2: TECHNICIAN SETTINGS GUIDE
        ===================================================================== */}
        {showTechSection && (
          <section
            id="technician"
            data-testid="section-technician"
            className="scroll-mt-24 space-y-5"
          >
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-4 border-b border-[#FED7AA]/70">
              <div className="space-y-1.5">
                <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#FFF4EC] border border-[#FED7AA] text-[11px] font-bold uppercase tracking-wider text-[#C2410C]">
                  <Smartphone className="w-3.5 h-3.5 text-[#EA580C]" aria-hidden="true" />
                  <span>Section 2 · Field Technician</span>
                </div>
                <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#1C1917] tracking-tight">
                  Technician Settings Guide
                </h2>
                <p className="text-sm text-[#44403C] max-w-2xl">
                  Keep your skill tags, shift hours, push notifications, and device security ready
                  so incoming dispatches reach you without delay.
                </p>
              </div>

              {!isSearching && (
                <button
                  type="button"
                  onClick={() =>
                    setSectionExpanded(
                      filteredTechItems,
                      !areAllExpanded(filteredTechItems)
                    )
                  }
                  className="self-start sm:self-auto inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#FFF8F2] hover:bg-[#FFF0E6] border border-[#FED7AA] text-xs font-bold text-[#9A3412] transition-colors shrink-0"
                >
                  <span>
                    {areAllExpanded(filteredTechItems) ? 'Collapse all' : 'Expand all'}
                  </span>
                </button>
              )}
            </div>

            {renderAccordionList(filteredTechItems)}
          </section>
        )}

        {/* =====================================================================
            SECTION 3: HOW AGENCY & TECHNICIAN SETTINGS WORK TOGETHER
        ===================================================================== */}
        {showWorkflowSection && (
          <section
            id="workflows"
            data-testid="section-workflows"
            className="scroll-mt-24"
          >
            <div className="relative rounded-3xl bg-[#FFF8F2] border border-[#FED7AA] p-6 sm:p-8 lg:p-10 space-y-7 overflow-hidden shadow-[0_24px_60px_-28px_rgba(28,25,23,0.14)]">
              <div
                className="ember-glow-plane absolute -right-24 -top-24 w-72 h-72 rounded-full opacity-55"
                aria-hidden="true"
              />

              <div className="relative space-y-1.5 max-w-2xl">
                <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white border border-[#FED7AA] text-[11px] font-bold uppercase tracking-wider text-[#C2410C]">
                  <GitBranch className="w-3.5 h-3.5 text-[#EA580C]" aria-hidden="true" />
                  <span>Section 3 · End-to-End Flow</span>
                </div>
                <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#1C1917] tracking-tight">
                  How Agency &amp; Technician Settings Work Together
                </h2>
                <p className="text-sm text-[#44403C] leading-relaxed">
                  Admin configuration and technician preferences connect directly when a new work
                  order enters the system.
                </p>
              </div>

              <div className="relative grid grid-cols-1 lg:grid-cols-3 gap-5 items-stretch">
                {WORKFLOW_STEPS.map((step, index) => (
                  <div key={step.stepNumber} className="relative flex flex-col">
                    <div className="flex-1 rounded-2xl bg-white/95 border border-[#FED7AA] p-5 sm:p-6 shadow-xs flex flex-col justify-between gap-4">
                      <div className="space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center justify-center w-9 h-9 rounded-xl bg-[#EA580C] text-white font-display font-extrabold text-sm tabular-nums shadow-xs">
                            {step.stepNumber}
                          </span>
                          <span className="px-2.5 py-1 rounded-full bg-[#FFF4EC] border border-[#FED7AA] text-[11px] font-bold text-[#9A3412]">
                            {step.role}
                          </span>
                        </div>

                        <h3 className="font-display text-lg font-bold text-[#1C1917]">
                          {step.title}
                        </h3>

                        <p className="text-sm text-[#44403C] leading-relaxed">
                          {step.description}
                        </p>

                        <button
                          type="button"
                          onClick={() => setLightboxImage(step.screenshot)}
                          aria-label={`Enlarge screenshot: ${step.screenshot.caption}`}
                          className="block w-full rounded-xl overflow-hidden border border-[#FED7AA] bg-[#FFF8F2] group focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#EA580C]"
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={step.screenshot.src}
                            alt={step.screenshot.alt}
                            loading="lazy"
                            className="w-full aspect-[16/10] object-cover object-top transition-transform duration-200 group-hover:scale-[1.02]"
                          />
                        </button>
                      </div>

                      <ul className="space-y-2 pt-3 border-t border-[#FED7AA]/60">
                        {step.highlights.map((point) => (
                          <li
                            key={point}
                            className="flex items-start gap-2 text-xs font-medium text-[#1C1917]"
                          >
                            <CheckCircle2
                              className="w-3.5 h-3.5 text-[#059669] shrink-0 mt-0.5"
                              aria-hidden="true"
                            />
                            <span>{point}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    {/* Visual Connector Arrow */}
                    {index < WORKFLOW_STEPS.length - 1 && (
                      <>
                        <div
                          className="hidden lg:flex absolute -right-4 top-1/2 -translate-y-1/2 z-10 w-7 h-7 rounded-full bg-[#C2410C] text-white items-center justify-center shadow-sm ring-4 ring-[#FFF8F2]"
                          aria-hidden="true"
                        >
                          <ArrowRight className="w-3.5 h-3.5" />
                        </div>
                        <div
                          className="flex lg:hidden justify-center -mb-2.5 mt-2.5 z-10"
                          aria-hidden="true"
                        >
                          <span className="w-7 h-7 rounded-full bg-[#C2410C] text-white inline-flex items-center justify-center shadow-sm">
                            <ArrowDown className="w-3.5 h-3.5" />
                          </span>
                        </div>
                      </>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </section>
        )}

        {/* =====================================================================
            SECTION 4: SELF-SERVE TROUBLESHOOTING & FAQS
        ===================================================================== */}
        {showFaqSection && (
          <section
            id="troubleshooting"
            data-testid="section-troubleshooting"
            className="scroll-mt-24 space-y-5"
          >
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-4 border-b border-[#FED7AA]/70">
              <div className="space-y-1.5">
                <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#FFF4EC] border border-[#FED7AA] text-[11px] font-bold uppercase tracking-wider text-[#C2410C]">
                  <LifeBuoy className="w-3.5 h-3.5 text-[#EA580C]" aria-hidden="true" />
                  <span>Section 4 · Self-Serve Fixes</span>
                </div>
                <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#1C1917] tracking-tight">
                  Self-Serve Troubleshooting &amp; FAQs
                </h2>
                <p className="text-sm text-[#44403C] max-w-2xl">
                  Common answers for missed job dispatches, role-restricted controls, unsaved
                  changes, and offline field sync.
                </p>
              </div>

              {!isSearching && (
                <button
                  type="button"
                  onClick={() =>
                    setSectionExpanded(
                      filteredFaqItems,
                      !areAllExpanded(filteredFaqItems)
                    )
                  }
                  className="self-start sm:self-auto inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#FFF8F2] hover:bg-[#FFF0E6] border border-[#FED7AA] text-xs font-bold text-[#9A3412] transition-colors shrink-0"
                >
                  <span>
                    {areAllExpanded(filteredFaqItems) ? 'Collapse all' : 'Expand all'}
                  </span>
                </button>
              )}
            </div>

            {renderAccordionList(filteredFaqItems)}
          </section>
        )}

        {/* Still Need Help / Quick Navigation Card */}
        <section
          aria-label="Direct support and settings links"
          className="rounded-3xl bg-white border border-[#FED7AA] p-6 sm:p-8 shadow-[0_18px_45px_-24px_rgba(234,88,12,0.18)] flex flex-col md:flex-row items-start md:items-center justify-between gap-6"
        >
          <div className="space-y-1.5 max-w-xl">
            <h2 className="font-display text-xl font-bold text-[#1C1917]">
              Still need help with your workspace?
            </h2>
            <p className="text-sm text-[#44403C] leading-relaxed">
              Reach our support team directly by email or head back to your settings screen to
              apply what you checked here.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 w-full md:w-auto">
            <a
              href={`mailto:${SITE_CONFIG.EMAILS.support}?subject=VigilAMC%20Settings%20Support`}
              className="btn-flame flex-1 sm:flex-initial min-h-[44px] px-5 py-2.5 rounded-xl text-white text-sm font-bold inline-flex items-center justify-center gap-2"
            >
              <Mail className="w-4 h-4" aria-hidden="true" />
              <span>Email Support</span>
            </a>
            <Link
              href="/contact"
              className="btn-ghost-flame flex-1 sm:flex-initial min-h-[44px] px-5 py-2.5 rounded-xl text-sm font-bold inline-flex items-center justify-center gap-1.5"
            >
              <span>Contact Team</span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </Link>
          </div>
        </section>
      </div>

      {/* Screenshot Lightbox Modal */}
      {lightboxImage && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={lightboxImage.caption}
          data-testid="help-screenshot-lightbox"
          onClick={() => setLightboxImage(null)}
          className="fixed inset-0 z-[100] bg-[#1C1917]/75 backdrop-blur-xs p-4 sm:p-6 flex items-center justify-center overflow-y-auto"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-4xl rounded-3xl bg-white border border-[#FED7AA] shadow-2xl overflow-hidden my-auto"
          >
            <div className="px-5 py-3.5 border-b border-[#FED7AA]/70 bg-[#FFF8F2] flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 min-w-0">
                {lightboxImage.orientation === 'mobile' ? (
                  <Smartphone className="w-4 h-4 text-[#EA580C] shrink-0" aria-hidden="true" />
                ) : (
                  <Monitor className="w-4 h-4 text-[#EA580C] shrink-0" aria-hidden="true" />
                )}
                <p className="text-xs sm:text-sm font-bold text-[#1C1917] truncate">
                  {lightboxImage.caption}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setLightboxImage(null)}
                aria-label="Close screenshot preview"
                className="w-9 h-9 rounded-xl bg-white hover:bg-[#FFF0E6] border border-[#FED7AA] text-[#1C1917] flex items-center justify-center shrink-0 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 sm:p-6 bg-[#FFF8F2]/60 flex justify-center max-h-[80vh] overflow-y-auto">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={lightboxImage.src}
                alt={lightboxImage.alt}
                className={
                  lightboxImage.orientation === 'mobile'
                    ? 'max-h-[72vh] w-auto rounded-2xl border border-[#FED7AA] shadow-lg'
                    : 'w-full h-auto rounded-xl border border-[#FED7AA] shadow-md'
                }
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
