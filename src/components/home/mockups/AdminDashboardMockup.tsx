'use client';

import React, { useMemo, useState } from 'react';
import {
  LayoutDashboard,
  Flame,
  Building2,
  ShieldCheck,
  CheckCircle2,
  AlertTriangle,
  Clock,
  Wrench,
  TrendingUp,
  Plus,
  Search,
  Users,
  FileText,
  FileSpreadsheet,
  ArrowRight,
  MailCheck,
  ArrowUpDown,
  MapPin,
  RotateCw,
} from 'lucide-react';

export type AdminMockupView = 'OVERVIEW' | 'CLIENT_INSIGHTS' | 'FIRE_EQUIPMENT';
type RangeKey = '7D' | '30D' | '90D';
type MetricKey = 'INSPECTIONS' | 'COMPLIANCE';
type EquipFilter = 'ALL' | 'OVERDUE' | 'DUE_SOON' | 'VERIFIED';
type ClientSort = 'COMPLIANCE_ASC' | 'COMPLIANCE_DESC' | 'EXPIRING_DESC';

interface AdminDashboardMockupProps {
  variant?: 'hero' | 'compact' | 'full';
  initialView?: AdminMockupView;
  activeView?: AdminMockupView;
  onViewChange?: (view: AdminMockupView) => void;
  hideMobileTabs?: boolean;
  className?: string;
}

const CHART_SERIES: Record<
  MetricKey,
  Record<
    RangeKey,
    { labels: string[]; values: number[]; unit: string; delta: string }
  >
> = {
  INSPECTIONS: {
    '7D': {
      labels: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
      values: [5, 7, 6, 9, 8, 5, 2],
      unit: 'checks',
      delta: '+18.4% vs prior 7d',
    },
    '30D': {
      labels: ['Wk 1', 'Wk 2', 'Wk 3', 'Wk 4'],
      values: [34, 41, 46, 54],
      unit: 'checks',
      delta: '+24.1% vs prior 30d',
    },
    '90D': {
      labels: ['Oct', 'Nov', 'Dec'],
      values: [148, 169, 196],
      unit: 'checks',
      delta: '+32.4% vs prior 90d',
    },
  },
  COMPLIANCE: {
    '7D': {
      labels: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
      values: [93, 94, 94, 95, 96, 96, 97],
      unit: '%',
      delta: '+4.0% vs prior 7d',
    },
    '30D': {
      labels: ['Wk 1', 'Wk 2', 'Wk 3', 'Wk 4'],
      values: [91, 93, 95, 97],
      unit: '%',
      delta: '+6.0% vs prior 30d',
    },
    '90D': {
      labels: ['Oct', 'Nov', 'Dec'],
      values: [88, 93, 97],
      unit: '%',
      delta: '+9.0% vs prior 90d',
    },
  },
};

interface ClientAccountItem {
  id: string;
  name: string;
  contactPerson: string;
  city: string;
  sites: number;
  assets: number;
  compliance: number;
  expiring30d: number;
  okCount: number;
  dueSoonCount: number;
  overdueCount: number;
  portalUsers: number;
  receiptStatus: 'Signed' | 'Sent';
  lastInspection: string;
}

const CLIENT_ACCOUNTS: ClientAccountItem[] = [
  {
    id: 'horizon',
    name: 'Horizon IT Park',
    contactPerson: 'Suresh Menon',
    city: 'Sector 62, Noida',
    sites: 3,
    assets: 240,
    compliance: 98,
    expiring30d: 4,
    okCount: 236,
    dueSoonCount: 4,
    overdueCount: 0,
    portalUsers: 3,
    receiptStatus: 'Signed',
    lastInspection: '04 Dec 2026',
  },
  {
    id: 'emerald',
    name: 'Emerald Heights RWA',
    contactPerson: 'Priya Kulkarni',
    city: 'Golf Course Ext, Gurugram',
    sites: 4,
    assets: 312,
    compliance: 91,
    expiring30d: 14,
    okCount: 294,
    dueSoonCount: 14,
    overdueCount: 4,
    portalUsers: 2,
    receiptStatus: 'Sent',
    lastInspection: '02 Dec 2026',
  },
  {
    id: 'sunrise',
    name: 'Sunrise Commercial Plaza',
    contactPerson: 'Vikram Desai',
    city: 'Andheri East, Mumbai',
    sites: 2,
    assets: 168,
    compliance: 96,
    expiring30d: 6,
    okCount: 162,
    dueSoonCount: 6,
    overdueCount: 0,
    portalUsers: 2,
    receiptStatus: 'Signed',
    lastInspection: '05 Dec 2026',
  },
];

interface EquipmentRegistryItem {
  tag: string;
  building: string;
  type: string;
  capacity: string;
  location: string;
  cycle: string;
  nextDue: string;
  countdown: string;
  status: 'OVERDUE' | 'DUE_SOON' | 'VERIFIED';
}

const EQUIPMENT_ITEMS: EquipmentRegistryItem[] = [
  {
    tag: 'EXT-104',
    building: 'Emerald Heights RWA',
    type: 'ABC Dry Powder',
    capacity: '6 kg',
    location: 'Tower B, Lobby',
    cycle: 'Quarterly',
    nextDue: '02 Dec 2026',
    countdown: '4d overdue',
    status: 'OVERDUE',
  },
  {
    tag: 'HYD-012',
    building: 'Horizon IT Park',
    type: 'Jockey Pump',
    capacity: '15 HP',
    location: 'B2 Pump Room',
    cycle: 'Monthly',
    nextDue: '12 Dec 2026',
    countdown: 'Due in 6d',
    status: 'DUE_SOON',
  },
  {
    tag: 'EXT-208',
    building: 'Sunrise Commercial',
    type: 'CO2 Extinguisher',
    capacity: '4.5 kg',
    location: 'Floor 4, Server Room',
    cycle: 'Quarterly',
    nextDue: '18 Jan 2027',
    countdown: 'Due in 43d',
    status: 'VERIFIED',
  },
  {
    tag: 'SPR-041',
    building: 'Emerald Heights RWA',
    type: 'Wet Riser Valve',
    capacity: '100 mm',
    location: 'Tower A, Staircase 2',
    cycle: 'Quarterly',
    nextDue: '04 Dec 2026',
    countdown: '2d overdue',
    status: 'OVERDUE',
  },
  {
    tag: 'ALM-009',
    building: 'Horizon IT Park',
    type: 'Addressable FACP',
    capacity: '4-Loop',
    location: 'Ground Control Desk',
    cycle: 'Monthly',
    nextDue: '19 Dec 2026',
    countdown: 'Due in 13d',
    status: 'DUE_SOON',
  },
  {
    tag: 'EXT-319',
    building: 'Horizon IT Park',
    type: 'Clean Agent FE-36',
    capacity: '4 kg',
    location: 'Floor 2, UPS Room',
    cycle: 'Annual',
    nextDue: '15 Mar 2027',
    countdown: 'Due in 99d',
    status: 'VERIFIED',
  },
];

const NAV_TABS: { id: AdminMockupView; label: string; shortLabel: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'OVERVIEW', label: 'Overview', shortLabel: 'Overview', icon: LayoutDashboard },
  { id: 'CLIENT_INSIGHTS', label: 'Client Insights', shortLabel: 'Clients', icon: ShieldCheck },
  { id: 'FIRE_EQUIPMENT', label: 'Fire Equipment', shortLabel: 'Equipment', icon: Flame },
];

export function AdminDashboardMockup({
  variant = 'hero',
  initialView = 'OVERVIEW',
  activeView: controlledView,
  onViewChange,
  hideMobileTabs = false,
  className = '',
}: AdminDashboardMockupProps) {
  const [internalView, setInternalView] = useState<AdminMockupView>(initialView);
  const currentView = controlledView ?? internalView;

  const [range, setRange] = useState<RangeKey>('30D');
  const [metric, setMetric] = useState<MetricKey>('INSPECTIONS');
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const [equipFilter, setEquipFilter] = useState<EquipFilter>('ALL');
  const [equipQuery, setEquipQuery] = useState('');
  const [clientSort, setClientSort] = useState<ClientSort>('COMPLIANCE_ASC');
  const [selectedClientId, setSelectedClientId] = useState<string>('horizon');
  const [schedulingRan, setSchedulingRan] = useState(false);

  const selectView = (next: AdminMockupView) => {
    if (onViewChange) {
      onViewChange(next);
    } else {
      setInternalView(next);
    }
  };

  const activeSeries = CHART_SERIES[metric][range];

  const chartData = useMemo(() => {
    const vals = activeSeries.values;
    const maxVal = Math.max(...vals, 1);
    const minVal = Math.min(...vals, 0);
    const baseMin = metric === 'COMPLIANCE' ? Math.max(80, minVal - 4) : 0;
    const span = Math.max(1, maxVal - baseMin);

    const pts = vals.map((v, i) => {
      const x = vals.length === 1 ? 260 : 28 + (i / (vals.length - 1)) * 464;
      const y = 112 - ((v - baseMin) / span) * 84;
      return { x, y, v, label: activeSeries.labels[i] };
    });

    const linePath = pts
      .map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`)
      .join(' ');
    const areaPath = `${linePath} L${pts[pts.length - 1].x.toFixed(1)},124 L${pts[0].x.toFixed(1)},124 Z`;

    return { pts, linePath, areaPath };
  }, [activeSeries, metric]);

  const sortedClients = useMemo(() => {
    return [...CLIENT_ACCOUNTS].sort((a, b) => {
      if (clientSort === 'COMPLIANCE_ASC') return a.compliance - b.compliance;
      if (clientSort === 'COMPLIANCE_DESC') return b.compliance - a.compliance;
      return b.expiring30d - a.expiring30d;
    });
  }, [clientSort]);

  const filteredEquipment = useMemo(() => {
    const q = equipQuery.trim().toLowerCase();
    return EQUIPMENT_ITEMS.filter((item) => {
      if (equipFilter !== 'ALL' && item.status !== equipFilter) return false;
      if (q) {
        const hay = `${item.tag} ${item.building} ${item.type} ${item.location}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [equipFilter, equipQuery]);

  // COMPACT VARIANT (used inside TrioOverviewSection card)
  if (variant === 'compact') {
    return (
      <div
        data-testid="admin-mockup-compact"
        className={`w-full bg-[#FFF8F2] text-left select-none overflow-hidden ${className}`}
      >
        <div className="grid grid-cols-12 min-h-[210px]">
          {/* Mini Icon + Label Sidebar */}
          <div className="col-span-3 bg-white/85 border-r border-[#FED7AA]/70 p-2 flex flex-col justify-between">
            <div className="space-y-1.5">
              <div className="flex items-center gap-1 pb-1.5 border-b border-[#FED7AA]/60">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/brand/logo-tile-192.png"
                  alt=""
                  width={15}
                  height={15}
                  className="w-3.5 h-3.5 rounded object-cover shrink-0"
                />
                <span className="text-[8.5px] font-bold text-[#1C1917] leading-none">
                  Vigil<span className="text-[#C2410C]">AMC</span>
                </span>
              </div>
              <div className="px-1.5 py-1 rounded-md bg-[#FFF0E6] text-[#C2410C] text-[8px] font-bold flex items-center gap-1">
                <LayoutDashboard className="w-2.5 h-2.5 shrink-0" aria-hidden="true" />
                <span>Home</span>
              </div>
              <div className="px-1.5 py-1 rounded-md text-[#44403C] text-[8px] font-medium flex items-center gap-1">
                <ShieldCheck className="w-2.5 h-2.5 shrink-0" aria-hidden="true" />
                <span>Clients</span>
              </div>
              <div className="px-1.5 py-1 rounded-md text-[#44403C] text-[8px] font-medium flex items-center gap-1">
                <Flame className="w-2.5 h-2.5 shrink-0" aria-hidden="true" />
                <span>Assets</span>
              </div>
              <div className="px-1.5 py-1 rounded-md text-[#44403C] text-[8px] font-medium flex items-center gap-1">
                <FileText className="w-2.5 h-2.5 shrink-0" aria-hidden="true" />
                <span>Form B</span>
              </div>
            </div>
            <div className="text-[7px] font-semibold text-[#78716C] pt-1 border-t border-[#FED7AA]/50">
              1,248 units
            </div>
          </div>

          {/* Main Compact Canvas */}
          <div className="col-span-9 p-2.5 space-y-2">
            <div className="flex items-center justify-between gap-1">
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="text-[10px] font-extrabold text-[#1C1917]">Overview</span>
                <span className="px-1.5 py-0.5 rounded-full bg-[#FFF0E6] text-[#C2410C] border border-[#FED7AA] text-[7px] font-bold shrink-0">
                  Live
                </span>
              </div>
              <span className="px-1.5 py-0.5 rounded bg-[#C2410C] text-white text-[7px] font-bold shrink-0">
                + Add Asset
              </span>
            </div>

            {/* 4 Mini KPI Cards */}
            <div className="grid grid-cols-4 gap-1">
              <div className="rounded-lg bg-white border border-[#DC2626]/30 p-1.5">
                <div className="text-[7px] font-semibold text-[#44403C]">Overdue</div>
                <div className="text-xs font-extrabold text-[#DC2626] tabular-nums leading-tight mt-0.5">4</div>
              </div>
              <div className="rounded-lg bg-white border border-[#FED7AA] p-1.5">
                <div className="text-[7px] font-semibold text-[#44403C]">Due 30d</div>
                <div className="text-xs font-extrabold text-[#D97706] tabular-nums leading-tight mt-0.5">18</div>
              </div>
              <div className="rounded-lg bg-white border border-[#FED7AA] p-1.5">
                <div className="text-[7px] font-semibold text-[#44403C]">Repairs</div>
                <div className="text-xs font-extrabold text-[#1C1917] tabular-nums leading-tight mt-0.5">6</div>
              </div>
              <div className="rounded-lg bg-white border border-[#059669]/30 p-1.5">
                <div className="text-[7px] font-semibold text-[#44403C]">Done</div>
                <div className="text-xs font-extrabold text-[#059669] tabular-nums leading-tight mt-0.5">42</div>
              </div>
            </div>

            {/* Mini Flame Trend Card */}
            <div className="rounded-lg bg-white border border-[#FED7AA]/80 p-2">
              <div className="flex items-center justify-between mb-1">
                <span className="text-[8px] font-bold text-[#1C1917]">Compliance &amp; Audit Velocity</span>
                <span className="text-[7px] font-bold text-[#059669] bg-[#ECFDF5] px-1.5 py-0.5 rounded-full">
                  +24.1%
                </span>
              </div>
              <svg viewBox="0 0 220 56" className="w-full h-11 overflow-visible" aria-hidden="true">
                <defs>
                  <linearGradient id="compactFlameFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#EA580C" stopOpacity="0.28" />
                    <stop offset="100%" stopColor="#FFF8F2" stopOpacity="0" />
                  </linearGradient>
                </defs>
                <line x1="6" y1="14" x2="214" y2="14" stroke="rgba(28,25,23,0.06)" />
                <line x1="6" y1="32" x2="214" y2="32" stroke="rgba(28,25,23,0.06)" />
                <path
                  d="M10,44 L76,34 L142,24 L210,11 L210,50 L10,50 Z"
                  fill="url(#compactFlameFill)"
                />
                <path
                  d="M10,44 L76,34 L142,24 L210,11"
                  fill="none"
                  stroke="#EA580C"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                {[
                  { x: 10, y: 44 },
                  { x: 76, y: 34 },
                  { x: 142, y: 24 },
                  { x: 210, y: 11 },
                ].map((pt, i) => (
                  <circle key={i} cx={pt.x} cy={pt.y} r="3" fill="#FFFFFF" stroke="#EA580C" strokeWidth="2" />
                ))}
              </svg>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const isHero = variant === 'hero';

  return (
    <div
      data-testid={isHero ? 'hero-admin-dashboard-mockup' : 'full-admin-dashboard-mockup'}
      className={`relative w-full bg-[#FFF8F2] text-left overflow-hidden ${className}`}
    >
      {/* Subtle warm radial ember glow behind glass surfaces */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-12 right-8 w-72 h-56 rounded-full"
        style={{
          background:
            'radial-gradient(circle, rgba(234, 88, 12, 0.14) 0%, rgba(255, 140, 66, 0.06) 50%, rgba(255, 248, 242, 0) 75%)',
        }}
      />

      {/* Mobile / Small-Screen Module Switcher Strip (hidden when parent already shows tabs) */}
      {!hideMobileTabs && (
        <div
          role="tablist"
          aria-label="Admin dashboard sections"
          className="flex md:hidden items-center gap-1 p-2 bg-white/90 border-b border-[#FED7AA]/80 overflow-x-auto"
        >
          {NAV_TABS.map((tab) => {
            const Icon = tab.icon;
            const active = currentView === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => selectView(tab.id)}
                className={`flex-1 min-w-[96px] inline-flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-[#C2410C] text-white shadow-xs'
                    : 'text-[#44403C] bg-[#FFF8F2] hover:bg-[#FFF0E6]'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>{tab.shortLabel}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* Main Desktop Split: Authentic AdminSidebar + Live Workspace Pane */}
      <div
        className={`relative z-10 grid grid-cols-1 md:grid-cols-12 ${
          isHero ? 'min-h-[410px] sm:min-h-[420px]' : 'min-h-[490px] sm:min-h-[520px]'
        }`}
      >
        {/* Left Sidebar (matches src/components/admin/AdminSidebar.tsx) */}
        <aside
          aria-label="Dashboard navigation preview"
          className="hidden md:flex md:col-span-3 flex-col justify-between bg-white/85 backdrop-blur-md border-r border-[#FED7AA]/75 p-3"
        >
          <div className="space-y-3">
            {/* Brand Lockup */}
            <div className="flex items-center gap-2 pb-2.5 border-b border-[#1C1917]/10">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src="/brand/logo-tile-192.png"
                alt="VigilAMC"
                width={26}
                height={26}
                className="w-6 h-6 rounded-lg object-cover shrink-0 shadow-2xs"
              />
              <div className="min-w-0">
                <div className="flex items-center gap-1">
                  <span className="font-display font-bold text-xs tracking-tight text-[#1C1917]">
                    Vigil<span className="text-[#C2410C]">AMC</span>
                  </span>
                  <span className="text-[8px] font-bold px-1.5 py-0.5 rounded-full bg-[#FFF0E6] text-[#C2410C] border border-[#FED7AA]">
                    Live
                  </span>
                </div>
                <div className="text-[9px] text-[#78716C] truncate">Apex Fire Safety</div>
              </div>
            </div>

            {/* Interactive Core Tabs */}
            <div role="tablist" aria-label="Dashboard modules" className="space-y-1">
              {NAV_TABS.map((tab) => {
                const Icon = tab.icon;
                const active = currentView === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    data-testid={`admin-mockup-tab-${tab.id.toLowerCase()}`}
                    aria-selected={active}
                    onClick={() => selectView(tab.id)}
                    className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl text-[11px] font-bold transition-all cursor-pointer ${
                      active
                        ? 'bg-[#FFF0E6] text-[#C2410C] border border-[#FED7AA] shadow-2xs'
                        : 'text-[#44403C] hover:bg-[#FFF8F2] hover:text-[#1C1917] border border-transparent'
                    }`}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <Icon
                        className={`w-3.5 h-3.5 shrink-0 ${
                          active ? 'text-[#C2410C]' : 'text-[#78716C]'
                        }`}
                        aria-hidden="true"
                      />
                      <span className="truncate">{isHero ? tab.shortLabel : tab.label}</span>
                    </span>
                    {tab.id === 'FIRE_EQUIPMENT' && (
                      <span className="text-[9px] font-extrabold px-1.5 py-0.5 rounded-full bg-[#FEE2E2] text-[#DC2626] tabular-nums">
                        4
                      </span>
                    )}
                  </button>
                );
              })}

              {/* Secondary Context Nav Items (read-only live chrome fidelity) */}
              <div className="pt-1.5 mt-1.5 border-t border-[#1C1917]/8 space-y-1">
                <div className="flex items-center justify-between px-2.5 py-1.5 rounded-lg text-[10px] font-medium text-[#78716C]">
                  <span className="flex items-center gap-2 truncate">
                    <CheckCircle2 className="w-3 h-3 shrink-0" aria-hidden="true" />
                    <span className="truncate">Inspections</span>
                  </span>
                  <span className="text-[9px] font-bold px-1.5 py-0.2 rounded-full bg-[#DC2626] text-white tabular-nums">
                    6
                  </span>
                </div>
                <div className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-[10px] font-medium text-[#78716C]">
                  <Users className="w-3 h-3 shrink-0" aria-hidden="true" />
                  <span className="truncate">Field Team (8)</span>
                </div>
                <div className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-[10px] font-medium text-[#78716C]">
                  <FileText className="w-3 h-3 shrink-0" aria-hidden="true" />
                  <span className="truncate">Form B Reports</span>
                </div>
              </div>
            </div>
          </div>

          {/* Admin Profile Footer */}
          <div className="pt-2.5 border-t border-[#1C1917]/10 flex items-center gap-2">
            <span className="w-6 h-6 rounded-full bg-[#C2410C] text-white text-[10px] font-bold flex items-center justify-center shrink-0">
              RK
            </span>
            <div className="min-w-0">
              <div className="text-[10px] font-bold text-[#1C1917] truncate">Rajesh Kapoor</div>
              <div className="text-[9px] text-[#78716C] truncate">Agency Admin</div>
            </div>
          </div>
        </aside>

        {/* Right Main Content Pane */}
        <div className="md:col-span-9 p-3.5 sm:p-4 lg:p-5 flex flex-col justify-between gap-3 overflow-hidden">
          {/* ========================================================== */}
          {/* VIEW 1: OVERVIEW SUMMARY                                   */}
          {/* ========================================================== */}
          {currentView === 'OVERVIEW' && (
            <div data-testid="admin-view-overview" className="space-y-3">
              {/* Top Workspace Header */}
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[#1C1917]/10">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="font-display text-sm sm:text-base font-extrabold text-[#1C1917] tracking-tight">
                      Overview
                    </h3>
                    <span className="px-2 py-0.5 rounded-full bg-[#FFF0E6] text-[#C2410C] border border-[#FED7AA] text-[10px] font-bold">
                      Live AMC Workspace
                    </span>
                  </div>
                  <p className="text-[11px] text-[#44403C]">
                    Apex Fire Safety Services · License DL/FIRE/LIC/2026
                  </p>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setEquipFilter('OVERDUE');
                      selectView('FIRE_EQUIPMENT');
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#FFF0E6] hover:bg-[#FED7AA]/70 text-[#C2410C] border border-[#FED7AA] text-[10px] font-bold transition-colors cursor-pointer"
                  >
                    <Clock className="w-3 h-3" aria-hidden="true" />
                    <span>Expiry Radar</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => selectView('FIRE_EQUIPMENT')}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#C2410C] hover:bg-[#9A3412] text-white text-[10px] font-bold transition-colors cursor-pointer"
                  >
                    <Plus className="w-3 h-3" aria-hidden="true" />
                    <span>Add equipment</span>
                  </button>
                </div>
              </div>

              {/* 4 Operational Summary KPI Cards */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setEquipFilter('OVERDUE');
                    selectView('FIRE_EQUIPMENT');
                  }}
                  className="text-left p-2.5 rounded-xl bg-white/90 border border-[#DC2626]/40 hover:border-[#DC2626] shadow-2xs transition-colors cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-1 mb-1">
                    <span className="text-[10px] font-semibold text-[#44403C] truncate">Overdue</span>
                    <span className="p-1 rounded-lg bg-[#FEE2E2] text-[#DC2626]">
                      <AlertTriangle className="w-3 h-3" aria-hidden="true" />
                    </span>
                  </div>
                  <div className="text-lg sm:text-xl font-extrabold text-[#DC2626] tabular-nums leading-none">
                    4
                  </div>
                  <div className="text-[9px] text-[#44403C] mt-1 truncate">Needs inspection</div>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setEquipFilter('DUE_SOON');
                    selectView('FIRE_EQUIPMENT');
                  }}
                  className="text-left p-2.5 rounded-xl bg-white/90 border border-[#FED7AA] hover:border-[#EA580C] shadow-2xs transition-colors cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-1 mb-1">
                    <span className="text-[10px] font-semibold text-[#44403C] truncate">Due in 30d</span>
                    <span className="p-1 rounded-lg bg-[#FFF0E6] text-[#D97706]">
                      <Clock className="w-3 h-3" aria-hidden="true" />
                    </span>
                  </div>
                  <div className="text-lg sm:text-xl font-extrabold text-[#1C1917] tabular-nums leading-none">
                    18
                  </div>
                  <div className="text-[9px] text-[#44403C] mt-1 truncate">Upcoming cycles</div>
                </button>

                <div className="p-2.5 rounded-xl bg-white/90 border border-[#FED7AA] shadow-2xs">
                  <div className="flex items-center justify-between gap-1 mb-1">
                    <span className="text-[10px] font-semibold text-[#44403C] truncate">
                      {isHero ? 'Repairs' : 'Open repairs'}
                    </span>
                    <span className="p-1 rounded-lg bg-[#FFF0E6] text-[#C2410C]">
                      <Wrench className="w-3 h-3" aria-hidden="true" />
                    </span>
                  </div>
                  <div className="text-lg sm:text-xl font-extrabold text-[#1C1917] tabular-nums leading-none">
                    6
                  </div>
                  <div className="text-[9px] text-[#44403C] mt-1 truncate">Active jobs</div>
                </div>

                <div className="p-2.5 rounded-xl bg-white/90 border border-[#059669]/30 shadow-2xs">
                  <div className="flex items-center justify-between gap-1 mb-1">
                    <span className="text-[10px] font-semibold text-[#44403C] truncate">
                      {isHero ? 'Done (7d)' : 'Checked (7d)'}
                    </span>
                    <span className="p-1 rounded-lg bg-[#ECFDF5] text-[#059669]">
                      <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                    </span>
                  </div>
                  <div className="text-lg sm:text-xl font-extrabold text-[#059669] tabular-nums leading-none">
                    42
                  </div>
                  <div className="text-[9px] text-[#44403C] mt-1 truncate">GPS verified</div>
                </div>
              </div>

              {/* Interactive Compliance & Field Velocity Chart */}
              <div className="rounded-xl bg-white/90 border border-[#FED7AA]/85 p-3 space-y-2 shadow-2xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-xs font-bold text-[#1C1917]">
                      Compliance &amp; Field Velocity
                    </span>
                    <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#ECFDF5] text-[#059669] border border-[#059669]/25">
                      <TrendingUp className="w-2.5 h-2.5" aria-hidden="true" />
                      {activeSeries.delta}
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5">
                    {!isHero && (
                      <button
                        type="button"
                        onClick={() =>
                          setMetric((prev) =>
                            prev === 'INSPECTIONS' ? 'COMPLIANCE' : 'INSPECTIONS'
                          )
                        }
                        className="px-2 py-1 rounded-lg bg-[#FFF8F2] border border-[#FED7AA] text-[10px] font-bold text-[#1C1917] hover:border-[#C2410C] cursor-pointer"
                      >
                        {metric === 'INSPECTIONS' ? 'Inspections' : 'Compliance %'}
                      </button>
                    )}
                    <div
                      role="group"
                      aria-label="Chart time range"
                      className="inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-[#FFF8F2] border border-[#FED7AA]"
                    >
                      {(['7D', '30D', '90D'] as RangeKey[]).map((rk) => (
                        <button
                          key={rk}
                          type="button"
                          onClick={() => {
                            setRange(rk);
                            setHoverIdx(null);
                          }}
                          className={`px-2 py-0.5 rounded-md text-[10px] font-bold transition-colors cursor-pointer ${
                            range === rk
                              ? 'bg-[#C2410C] text-white'
                              : 'text-[#44403C] hover:text-[#1C1917]'
                          }`}
                        >
                          {rk}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="relative">
                  <svg
                    viewBox="0 0 520 138"
                    className={`w-full ${isHero ? 'h-[110px]' : 'h-[145px]'} overflow-visible`}
                    role="img"
                    aria-label="Agency inspection velocity chart"
                  >
                    <defs>
                      <linearGradient id={`flameStroke-${variant}`} x1="0%" y1="0%" x2="100%" y2="0%">
                        <stop offset="0%" stopColor="#EA580C" />
                        <stop offset="100%" stopColor="#FF8C42" />
                      </linearGradient>
                      <linearGradient id={`flameFill-${variant}`} x1="0%" y1="0%" x2="0%" y2="100%">
                        <stop offset="0%" stopColor="#EA580C" stopOpacity="0.26" />
                        <stop offset="100%" stopColor="#FFF8F2" stopOpacity="0.0" />
                      </linearGradient>
                    </defs>

                    {[24, 58, 92, 124].map((gy) => (
                      <line
                        key={gy}
                        x1="20"
                        y1={gy}
                        x2="500"
                        y2={gy}
                        stroke="rgba(28, 25, 23, 0.08)"
                        strokeWidth="1"
                      />
                    ))}

                    <path d={chartData.areaPath} fill={`url(#flameFill-${variant})`} />
                    <path
                      d={chartData.linePath}
                      fill="none"
                      stroke={`url(#flameStroke-${variant})`}
                      strokeWidth="3"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />

                    {chartData.pts.map((p, idx) => (
                      <g
                        key={p.label}
                        onMouseEnter={() => setHoverIdx(idx)}
                        onMouseLeave={() => setHoverIdx(null)}
                        className="cursor-pointer"
                      >
                        <circle
                          cx={p.x}
                          cy={p.y}
                          r={hoverIdx === idx ? 5.5 : 4}
                          fill="#FFFFFF"
                          stroke="#EA580C"
                          strokeWidth="2.4"
                        />
                        <text
                          x={p.x}
                          y={136}
                          textAnchor="middle"
                          fill="#44403C"
                          fontSize="10"
                          fontWeight="600"
                        >
                          {p.label}
                        </text>
                      </g>
                    ))}
                  </svg>

                  {hoverIdx !== null && chartData.pts[hoverIdx] && (
                    <div className="pointer-events-none absolute top-1 right-2 px-2.5 py-1 rounded-lg bg-white/95 border border-[#FED7AA] shadow-xs text-[10px]">
                      <span className="font-bold text-[#1C1917]">
                        {chartData.pts[hoverIdx].label}:{' '}
                      </span>
                      <span className="font-extrabold text-[#C2410C] tabular-nums">
                        {chartData.pts[hoverIdx].v} {activeSeries.unit}
                      </span>
                    </div>
                  )}
                </div>
              </div>

              {/* Resource Totals Strip */}
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => selectView('FIRE_EQUIPMENT')}
                  className="p-2.5 rounded-xl bg-white/90 border border-[#FED7AA]/80 hover:border-[#EA580C] flex items-center justify-between gap-1.5 text-left transition-colors cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="text-xs sm:text-sm font-extrabold text-[#1C1917] tabular-nums">
                      1,248
                    </div>
                    <div className="text-[9px] text-[#44403C] truncate">Fire equipment</div>
                  </div>
                  <ArrowRight className="w-3.5 h-3.5 text-[#C2410C] shrink-0" aria-hidden="true" />
                </button>

                <button
                  type="button"
                  onClick={() => selectView('CLIENT_INSIGHTS')}
                  className="p-2.5 rounded-xl bg-white/90 border border-[#FED7AA]/80 hover:border-[#EA580C] flex items-center justify-between gap-1.5 text-left transition-colors cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="text-xs sm:text-sm font-extrabold text-[#1C1917] tabular-nums">
                      28
                    </div>
                    <div className="text-[9px] text-[#44403C] truncate">Buildings</div>
                  </div>
                  <ArrowRight className="w-3.5 h-3.5 text-[#C2410C] shrink-0" aria-hidden="true" />
                </button>

                <button
                  type="button"
                  onClick={() => selectView('CLIENT_INSIGHTS')}
                  className="p-2.5 rounded-xl bg-white/90 border border-[#FED7AA]/80 hover:border-[#EA580C] flex items-center justify-between gap-1.5 text-left transition-colors cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="text-xs sm:text-sm font-extrabold text-[#1C1917] tabular-nums">
                      14
                    </div>
                    <div className="text-[9px] text-[#44403C] truncate">Client portals</div>
                  </div>
                  <ArrowRight className="w-3.5 h-3.5 text-[#C2410C] shrink-0" aria-hidden="true" />
                </button>
              </div>
            </div>
          )}

          {/* ========================================================== */}
          {/* VIEW 2: CLIENT INSIGHTS PORTAL                             */}
          {/* ========================================================== */}
          {currentView === 'CLIENT_INSIGHTS' && (
            <div data-testid="admin-view-client-insights" className="space-y-3">
              {/* Header */}
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[#1C1917]/10">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="font-display text-sm sm:text-base font-extrabold text-[#1C1917] tracking-tight">
                      Client Insights &amp; Portal
                    </h3>
                    <span className="px-2 py-0.5 rounded-full bg-[#ECFDF5] text-[#059669] border border-[#059669]/25 text-[10px] font-bold">
                      95.4% Portfolio Ready
                    </span>
                  </div>
                  <p className="text-[11px] text-[#44403C]">
                    Multi-site compliance rollup, 30-day expiry exposure, and white-label portal receipts
                  </p>
                </div>

                <div className="flex items-center gap-1.5">
                  <ArrowUpDown className="w-3 h-3 text-[#C2410C]" aria-hidden="true" />
                  <select
                    aria-label="Sort client accounts"
                    value={clientSort}
                    onChange={(e) => setClientSort(e.target.value as ClientSort)}
                    className="px-2 py-1 rounded-lg bg-white border border-[#FED7AA] text-[10px] font-bold text-[#1C1917] cursor-pointer"
                  >
                    <option value="COMPLIANCE_ASC">Lowest compliance first</option>
                    <option value="COMPLIANCE_DESC">Highest compliance first</option>
                    <option value="EXPIRING_DESC">Most expiring in 30d</option>
                  </select>
                </div>
              </div>

              {/* Client Rollup Cards */}
              <div
                className={`grid grid-cols-1 gap-2.5 ${
                  isHero ? 'sm:grid-cols-2' : 'sm:grid-cols-3'
                }`}
              >
                {(isHero ? sortedClients.slice(0, 2) : sortedClients).map((client) => {
                  const selected = selectedClientId === client.id;
                  const tone =
                    client.compliance >= 95
                      ? 'bg-[#ECFDF5] text-[#059669] border-[#A7F3D0]'
                      : 'bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]';
                  return (
                    <button
                      key={client.id}
                      type="button"
                      onClick={() => setSelectedClientId(client.id)}
                      className={`text-left rounded-xl bg-white p-3 space-y-2.5 border transition-all cursor-pointer ${
                        selected
                          ? 'border-[#C2410C] ring-1 ring-[#EA580C]/20 shadow-xs'
                          : 'border-[#FED7AA]/85 hover:border-[#EA580C]/60'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-xs font-extrabold text-[#1C1917] truncate">
                            {client.name}
                          </div>
                          <div className="text-[10px] text-[#78716C] truncate">
                            {client.contactPerson}
                          </div>
                        </div>
                        <span
                          className={`px-1.5 py-0.5 rounded-lg border text-[10px] font-extrabold tabular-nums shrink-0 ${tone}`}
                        >
                          {client.compliance}%
                        </span>
                      </div>

                      <div className="flex items-center gap-1.5 flex-wrap text-[9px] font-bold text-[#1C1917]">
                        <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-[#FFF8F2] border border-[#FED7AA]">
                          <Building2 className="w-2.5 h-2.5 text-[#C2410C]" aria-hidden="true" />
                          {client.sites} Sites
                        </span>
                        <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-[#FFF8F2] border border-[#FED7AA]">
                          {client.assets} Assets
                        </span>
                      </div>

                      <div className="grid grid-cols-3 gap-1 text-center">
                        <div className="rounded-md bg-[#ECFDF5] border border-[#A7F3D0]/70 py-1">
                          <div className="text-[8px] font-bold text-[#059669]">OK</div>
                          <div className="text-[11px] font-extrabold text-[#047857] tabular-nums">
                            {client.okCount}
                          </div>
                        </div>
                        <div className="rounded-md bg-[#FFFBEB] border border-[#FDE68A] py-1">
                          <div className="text-[8px] font-bold text-[#B45309]">DUE</div>
                          <div className="text-[11px] font-extrabold text-[#B45309] tabular-nums">
                            {client.dueSoonCount}
                          </div>
                        </div>
                        <div className="rounded-md bg-[#FEF2F2] border border-[#FECACA] py-1">
                          <div className="text-[8px] font-bold text-[#DC2626]">EXP</div>
                          <div className="text-[11px] font-extrabold text-[#DC2626] tabular-nums">
                            {client.overdueCount}
                          </div>
                        </div>
                      </div>

                      <div className="pt-1.5 border-t border-[#FED7AA]/50 flex items-center justify-between text-[9px]">
                        <span className="text-[#44403C]">{client.portalUsers} portal logins</span>
                        <span className="inline-flex items-center gap-0.5 font-bold text-[#059669]">
                          <MailCheck className="w-3 h-3" aria-hidden="true" />
                          Form B {client.receiptStatus}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Active Client Portal Receipt Strip */}
              {(() => {
                const activeClient =
                  CLIENT_ACCOUNTS.find((c) => c.id === selectedClientId) ?? CLIENT_ACCOUNTS[0];
                return (
                  <div className="rounded-xl bg-white/95 border border-[#FED7AA] p-3 flex flex-wrap items-center justify-between gap-2.5">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="w-8 h-8 rounded-lg bg-[#FFF0E6] border border-[#FED7AA] flex items-center justify-center text-[#C2410C] shrink-0">
                        <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                      </span>
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-[#1C1917] truncate">
                          {activeClient.name} · White-Label Client Portal
                        </div>
                        <div className="text-[10px] text-[#44403C] truncate">
                          {activeClient.city} · Last GPS inspection: {activeClient.lastInspection}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="px-2 py-1 rounded-lg bg-[#ECFDF5] text-[#047857] border border-[#A7F3D0] text-[10px] font-bold">
                        Form B Q4 {activeClient.receiptStatus}
                      </span>
                      <button
                        type="button"
                        onClick={() => selectView('FIRE_EQUIPMENT')}
                        className="px-2.5 py-1 rounded-lg bg-[#C2410C] text-white text-[10px] font-bold hover:bg-[#9A3412] transition-colors cursor-pointer"
                      >
                        View Assets
                      </button>
                    </div>
                  </div>
                );
              })()}
            </div>
          )}

          {/* ========================================================== */}
          {/* VIEW 3: FIRE EQUIPMENT REGISTRY                            */}
          {/* ========================================================== */}
          {currentView === 'FIRE_EQUIPMENT' && (
            <div data-testid="admin-view-fire-equipment" className="space-y-2.5">
              {/* Header */}
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#1C1917]/10">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="font-display text-sm sm:text-base font-extrabold text-[#1C1917] tracking-tight">
                      Fire Equipment Registry
                    </h3>
                    <span className="px-2 py-0.5 rounded-full bg-[#FFF0E6] text-[#C2410C] border border-[#FED7AA] text-[10px] font-bold tabular-nums">
                      1,248 Units
                    </span>
                  </div>
                  <p className="text-[11px] text-[#44403C]">
                    Asset Tag ID inventory with live service cycles and automated AMC scheduling
                  </p>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setSchedulingRan(true)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#C2410C] hover:bg-[#9A3412] text-white text-[10px] font-bold transition-colors cursor-pointer"
                  >
                    <RotateCw className="w-3 h-3" aria-hidden="true" />
                    <span>{schedulingRan ? '4 Work Orders Queued' : 'Run scheduling now'}</span>
                  </button>
                  {!isHero && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#ECFDF5] text-[#059669] border border-[#A7F3D0] text-[10px] font-bold">
                      <FileSpreadsheet className="w-3 h-3" aria-hidden="true" />
                      <span>Export .xlsx</span>
                    </span>
                  )}
                </div>
              </div>

              {/* Filter Chips + Search Bar */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div
                  role="group"
                  aria-label="Filter equipment by status"
                  className="inline-flex items-center gap-1 p-0.5 bg-white border border-[#FED7AA] rounded-lg text-[10px] font-bold"
                >
                  {(
                    [
                      { id: 'ALL', label: 'All (6)', activeCls: 'bg-[#1C1917] text-white' },
                      { id: 'OVERDUE', label: 'Overdue (2)', activeCls: 'bg-[#DC2626] text-white' },
                      { id: 'DUE_SOON', label: 'Due Soon (2)', activeCls: 'bg-[#D97706] text-white' },
                      { id: 'VERIFIED', label: 'Verified (2)', activeCls: 'bg-[#059669] text-white' },
                    ] as const
                  ).map((chip) => (
                    <button
                      key={chip.id}
                      type="button"
                      onClick={() => setEquipFilter(chip.id)}
                      className={`px-2 py-1 rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                        equipFilter === chip.id
                          ? chip.activeCls
                          : 'text-[#44403C] hover:bg-[#FFF0E6]'
                      }`}
                    >
                      {chip.label}
                    </button>
                  ))}
                </div>

                {!isHero && (
                  <div className="relative min-w-[170px] flex-1 sm:flex-initial">
                    <Search
                      className="w-3 h-3 text-[#78716C] absolute left-2.5 top-1/2 -translate-y-1/2"
                      aria-hidden="true"
                    />
                    <input
                      type="text"
                      value={equipQuery}
                      onChange={(e) => setEquipQuery(e.target.value)}
                      placeholder="Search Asset Tag or floor..."
                      aria-label="Search fire equipment"
                      className="w-full pl-7 pr-2.5 py-1.5 rounded-lg bg-white border border-[#FED7AA] text-[11px] text-[#1C1917] placeholder-[#78716C] focus:outline-none focus:border-[#C2410C]"
                    />
                  </div>
                )}
              </div>

              {/* Equipment Registry Table */}
              <div className="rounded-xl bg-white border border-[#FED7AA] overflow-x-auto shadow-2xs">
                <table className="w-full text-left text-[11px] border-collapse">
                  <thead className="bg-[#FFF8F2] text-[#44403C] text-[9px] font-bold uppercase tracking-wider border-b border-[#FED7AA]">
                    <tr>
                      <th className="py-2 px-2 whitespace-nowrap">Asset Tag</th>
                      <th className="py-2 px-2 whitespace-nowrap">Type &amp; Floor</th>
                      {!isHero && (
                        <th className="py-2 px-2 whitespace-nowrap hidden md:table-cell">Building</th>
                      )}
                      <th className="py-2 px-2 whitespace-nowrap hidden sm:table-cell">Next Due</th>
                      <th className="py-2 px-2 text-right whitespace-nowrap">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#FED7AA]/50">
                    {(isHero ? filteredEquipment.slice(0, 4) : filteredEquipment).map((eq) => (
                      <tr key={eq.tag} className="hover:bg-[#FFF8F2]/80 transition-colors">
                        <td className="py-2 px-2 whitespace-nowrap">
                          <span className="font-mono font-bold text-[10px] text-[#C2410C] bg-[#FFF0E6] px-1.5 py-0.5 rounded border border-[#C2410C]/25">
                            {eq.tag}
                          </span>
                        </td>
                        <td className="py-2 px-2">
                          <div className="font-bold text-[#1C1917] leading-tight">
                            {eq.capacity} {eq.type}
                          </div>
                          <div className="text-[10px] text-[#78716C] flex items-center gap-1 mt-0.5">
                            <MapPin className="w-2.5 h-2.5 text-[#C2410C] shrink-0" aria-hidden="true" />
                            <span className="truncate">{eq.location}</span>
                          </div>
                        </td>
                        {!isHero && (
                          <td className="py-2 px-2 text-[#44403C] font-medium hidden md:table-cell whitespace-nowrap">
                            <div>{eq.building}</div>
                            <span className="text-[9px] text-[#78716C]">{eq.cycle}</span>
                          </td>
                        )}
                        <td className="py-2 px-2 whitespace-nowrap hidden sm:table-cell">
                          <div className="font-bold text-[#1C1917] tabular-nums">{eq.nextDue}</div>
                          <div
                            className={`text-[9px] font-bold ${
                              eq.status === 'OVERDUE'
                                ? 'text-[#DC2626]'
                                : eq.status === 'DUE_SOON'
                                ? 'text-[#B45309]'
                                : 'text-[#059669]'
                            }`}
                          >
                            {eq.countdown}
                          </div>
                        </td>
                        <td className="py-2 px-2 text-right whitespace-nowrap">
                          <span
                            className={`inline-block px-2 py-0.5 rounded-full text-[9px] font-extrabold uppercase ${
                              eq.status === 'OVERDUE'
                                ? 'bg-[#FEE2E2] text-[#B91C1C] border border-[#DC2626]/30'
                                : eq.status === 'DUE_SOON'
                                ? 'bg-[#FEF3C7] text-[#92400E] border border-[#D97706]/30'
                                : 'bg-[#D1FAE5] text-[#065F46] border border-[#059669]/30'
                            }`}
                          >
                            {eq.status === 'OVERDUE'
                              ? 'OVERDUE'
                              : eq.status === 'DUE_SOON'
                              ? 'DUE SOON'
                              : 'VERIFIED'}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default AdminDashboardMockup;
