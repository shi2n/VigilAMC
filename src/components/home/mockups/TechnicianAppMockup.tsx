'use client';

import React, { useState } from 'react';
import Image from 'next/image';
import {
  Bell,
  MapPin,
  ChevronRight,
  Navigation,
  Phone,
  ArrowLeft,
  CheckCircle2,
  AlertTriangle,
  Camera,
  Mic,
  PenTool,
  Building2,
  History,
  MessageSquare,
  User,
  WifiOff,
  Check,
} from 'lucide-react';
import heroTechnician from '../../../../public/images/hero-technician-v2.jpg';

interface TechnicianAppMockupProps {
  variant?: 'hero' | 'compact' | 'full';
  activeScreen?: number;
  onSelectScreen?: (index: number) => void;
  className?: string;
}

const ASSIGNED_SITES = [
  {
    id: 'horizon',
    name: 'Horizon IT Park',
    area: 'Sector 62, Noida',
    units: 48,
    statusLabel: '2 Overdue',
    statusType: 'OVERDUE' as const,
  },
  {
    id: 'emerald',
    name: 'Emerald Heights RWA',
    area: 'Tower B, Gurugram',
    units: 64,
    statusLabel: '3 Due Soon',
    statusType: 'DUE_SOON' as const,
  },
];

const CHECKLIST_UNITS = [
  {
    tag: 'EXT-104',
    capacity: '6 kg ABC',
    floor: 'Basement 1',
    location: 'Basement 1, DG Set & Pump Room',
    status: 'OVERDUE' as const,
  },
  {
    tag: 'HYD-012',
    capacity: 'Landing Valve',
    floor: 'Floor 1',
    location: 'Floor 1, North Staircase',
    status: 'DONE' as const,
  },
  {
    tag: 'EXT-208',
    capacity: '4.5 kg CO2',
    floor: 'Server Room',
    location: 'Floor 4, Server Room Rack B',
    status: 'PENDING' as const,
  },
];

export function TechnicianAppMockup({
  variant = 'full',
  activeScreen: controlledScreen,
  onSelectScreen,
  className = '',
}: TechnicianAppMockupProps) {
  const [internalScreen, setInternalScreen] = useState(0);
  const screen = controlledScreen ?? internalScreen;

  const [isOfflineMode, setIsOfflineMode] = useState(false);
  const [siteFilter, setSiteFilter] = useState<'ALL' | 'OVERDUE' | 'DUE_SOON'>('ALL');
  const [floorFilter, setFloorFilter] = useState<'ALL' | 'Basement 1' | 'Floor 1' | 'Server Room'>('ALL');
  const [inspectionResult, setInspectionResult] = useState<'PASS' | 'FAIL'>('PASS');
  const [submittedNotice, setSubmittedNotice] = useState(false);

  const goToScreen = (idx: number) => {
    setSubmittedNotice(false);
    if (onSelectScreen) {
      onSelectScreen(idx);
    } else {
      setInternalScreen(idx);
    }
  };

  // COMPACT VARIANT (inside TrioOverviewSection small phone bezel)
  if (variant === 'compact') {
    return (
      <div
        data-testid="tech-mockup-compact"
        className={`w-full aspect-[9/19] bg-[#FFF8F2] text-left flex flex-col justify-between overflow-hidden select-none ${className}`}
      >
        {/* Top Unified Field Header */}
        <div className="bg-white border-b border-[#E8D5C8] px-2 py-1.5 flex items-center justify-between gap-1">
          <div className="flex items-center gap-1 min-w-0">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/brand/logo-tile-192.png"
              alt=""
              width={14}
              height={14}
              className="w-3.5 h-3.5 rounded object-cover shrink-0"
            />
            <span className="text-[8px] font-bold text-[#1C1917] truncate">
              Vigil<span className="text-[#C2410C]">AMC</span>
            </span>
          </div>
          <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-[#ECFDF5] border border-[#A7F3D0] text-[6.5px] font-bold text-[#047857]">
            <span className="w-1 h-1 rounded-full bg-[#10B981]" />
            Synced
          </span>
        </div>

        {/* Body */}
        <div className="p-2 space-y-1.5 flex-1">
          <div>
            <div className="text-[9px] font-extrabold text-[#1C1917] leading-tight">Hello, Rahul</div>
            <div className="text-[7px] text-[#5C524B]">3 assigned sites · GPS ±4m</div>
          </div>

          <div className="grid grid-cols-3 gap-1">
            <div className="rounded-lg bg-white border border-[#FECACA] p-1">
              <div className="text-[10px] font-extrabold text-[#DC2626] tabular-nums leading-none">2</div>
              <div className="text-[6.5px] font-bold text-[#1C1917] mt-0.5">Overdue</div>
            </div>
            <div className="rounded-lg bg-white border border-[#FDE68A] p-1">
              <div className="text-[10px] font-extrabold text-[#B45309] tabular-nums leading-none">5</div>
              <div className="text-[6.5px] font-bold text-[#1C1917] mt-0.5">Due Soon</div>
            </div>
            <div className="rounded-lg bg-white border border-[#E8D5C8] p-1">
              <div className="text-[10px] font-extrabold text-[#44403C] tabular-nums leading-none">3</div>
              <div className="text-[6.5px] font-bold text-[#1C1917] mt-0.5">Queued</div>
            </div>
          </div>

          <div className="rounded-xl bg-white border border-[#E8D5C8] p-2 space-y-1.5">
            <div className="flex items-start justify-between gap-1">
              <div className="min-w-0">
                <div className="text-[8.5px] font-extrabold text-[#1C1917] truncate">Horizon IT Park</div>
                <div className="text-[6.5px] text-[#5C524B] truncate">48 Equipment Units</div>
              </div>
              <span className="px-1 py-0.5 rounded bg-[#FEF2F2] text-[#DC2626] text-[6.5px] font-bold shrink-0">
                2 Due
              </span>
            </div>
            <div className="w-full py-1 rounded-md bg-[#D94E1F] text-white text-[7px] font-bold text-center">
              Start Inspection
            </div>
          </div>

          <div className="rounded-xl bg-white border border-[#E8D5C8] p-1.5">
            <div className="text-[8px] font-bold text-[#1C1917] truncate">Emerald Heights RWA</div>
            <div className="text-[6.5px] text-[#5C524B]">64 Units · 3 Due Soon</div>
          </div>
        </div>

        {/* Mini Bottom Nav */}
        <div className="bg-white border-t border-[#E8D5C8] px-2 py-1 grid grid-cols-4 text-center text-[6px] font-bold">
          <span className="text-[#C2410C]">Sites</span>
          <span className="text-[#78716C]">History</span>
          <span className="text-[#78716C]">Chat</span>
          <span className="text-[#78716C]">Profile</span>
        </div>
      </div>
    );
  }

  // HERO VARIANT (crisp phone in HeroSection right column)
  if (variant === 'hero') {
    const heroSites =
      siteFilter === 'ALL'
        ? ASSIGNED_SITES
        : ASSIGNED_SITES.filter((s) => s.statusType === siteFilter);

    return (
      <div
        data-testid="hero-technician-app-mockup"
        className={`w-full aspect-[9/19] bg-[#FFF8F2] text-left flex flex-col justify-between overflow-hidden ${className}`}
      >
        {/* Unified Field Header (matches TechnicianHeader.tsx) */}
        <div className="bg-white border-b border-[#E8D5C8] px-2.5 py-2 flex items-center justify-between gap-1.5 shrink-0">
          <div className="flex items-center gap-1.5 min-w-0">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/brand/logo-tile-192.png"
              alt="VigilAMC"
              width={20}
              height={20}
              className="w-5 h-5 rounded-md object-cover shrink-0"
            />
            <div className="min-w-0">
              <div className="text-[10px] font-extrabold text-[#1C1917] leading-none">
                Vigil<span className="text-[#C2410C]">AMC</span>
              </div>
              <div className="text-[7.5px] text-[#5C524B] truncate mt-0.5">Apex Fire Safety</div>
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => setIsOfflineMode((prev) => !prev)}
              title="Toggle offline outbox preview"
              className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full border text-[8px] font-bold cursor-pointer transition-colors ${
                isOfflineMode
                  ? 'bg-[#FFFBEB] border-[#FDE68A] text-[#B45309]'
                  : 'bg-[#ECFDF5] border-[#A7F3D0] text-[#047857]'
              }`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  isOfflineMode ? 'bg-[#D97706]' : 'bg-[#10B981]'
                }`}
              />
              <span>{isOfflineMode ? 'Offline · 3' : 'Synced'}</span>
            </button>
            <span className="relative w-5 h-5 rounded-md bg-[#FFF8F2] border border-[#E8D5C8] flex items-center justify-center">
              <Bell className="w-3 h-3 text-[#C2410C]" aria-hidden="true" />
              <span className="absolute -top-1 -right-1 w-3 h-3 rounded-full bg-[#EA580C] text-white text-[7px] font-bold flex items-center justify-center">
                2
              </span>
            </span>
          </div>
        </div>

        {/* Body */}
        <div className="p-2.5 space-y-2 flex-1 overflow-hidden">
          <div className="flex items-center justify-between gap-1">
            <div>
              <div className="text-xs font-extrabold text-[#1C1917] leading-tight">Hello, Rahul</div>
              <div className="text-[8.5px] text-[#5C524B]">3 assigned sites today</div>
            </div>
            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full bg-[#ECFDF5] text-[#047857] border border-[#A7F3D0] text-[7.5px] font-bold shrink-0">
              <MapPin className="w-2.5 h-2.5" aria-hidden="true" />
              GPS ±4m
            </span>
          </div>

          {/* 3 Equal-Width Summary Cards */}
          <div className="grid grid-cols-3 gap-1.5">
            <button
              type="button"
              onClick={() => setSiteFilter((p) => (p === 'OVERDUE' ? 'ALL' : 'OVERDUE'))}
              className={`p-1.5 rounded-xl border text-left transition-colors cursor-pointer ${
                siteFilter === 'OVERDUE'
                  ? 'bg-[#FEF2F2] border-[#DC2626]'
                  : 'bg-white border-[#E8D5C8]'
              }`}
            >
              <div className="text-sm font-extrabold text-[#DC2626] leading-none tabular-nums">2</div>
              <div className="text-[8px] font-bold text-[#1C1917] mt-1">Overdue</div>
            </button>
            <button
              type="button"
              onClick={() => setSiteFilter((p) => (p === 'DUE_SOON' ? 'ALL' : 'DUE_SOON'))}
              className={`p-1.5 rounded-xl border text-left transition-colors cursor-pointer ${
                siteFilter === 'DUE_SOON'
                  ? 'bg-[#FFFBEB] border-[#D97706]'
                  : 'bg-white border-[#E8D5C8]'
              }`}
            >
              <div className="text-sm font-extrabold text-[#B45309] leading-none tabular-nums">5</div>
              <div className="text-[8px] font-bold text-[#1C1917] mt-1">Due Soon</div>
            </button>
            <div className="p-1.5 rounded-xl bg-white border border-[#E8D5C8]">
              <div className="text-sm font-extrabold text-[#44403C] leading-none tabular-nums">
                {isOfflineMode ? 3 : 0}
              </div>
              <div className="text-[8px] font-bold text-[#1C1917] mt-1">Outbox</div>
            </div>
          </div>

          {/* My Assigned Sites */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-[9.5px] font-extrabold text-[#1C1917]">My Assigned Sites</span>
              <span className="text-[8px] font-bold text-[#5C524B]">{heroSites.length} Sites</span>
            </div>

            {heroSites.map((site) => (
              <div
                key={site.id}
                className="rounded-xl bg-white border border-[#E8D5C8] p-2 space-y-1.5 shadow-2xs"
              >
                <div className="flex items-start justify-between gap-1">
                  <div className="min-w-0">
                    <div className="text-[10px] font-extrabold text-[#1C1917] truncate">
                      {site.name}
                    </div>
                    <div className="text-[8px] text-[#5C524B] truncate">{site.area}</div>
                  </div>
                  <span
                    className={`px-1.5 py-0.5 rounded-full text-[7.5px] font-bold shrink-0 ${
                      site.statusType === 'OVERDUE'
                        ? 'bg-[#FEF2F2] text-[#DC2626] border border-[#FECACA]'
                        : 'bg-[#FFFBEB] text-[#B45309] border border-[#FDE68A]'
                    }`}
                  >
                    {site.statusLabel}
                  </span>
                </div>

                <div className="flex items-center justify-between text-[8px] text-[#44403C] pt-1 border-t border-[#F3E6DD]">
                  <span className="font-bold text-[#1C1917]">{site.units} Units</span>
                  <span className="inline-flex items-center gap-0.5 text-[#D94E1F] font-bold">
                    Start Check <ChevronRight className="w-2.5 h-2.5" aria-hidden="true" />
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Bottom Tab Bar */}
        <div className="bg-white border-t border-[#E8D5C8] px-2 py-1.5 grid grid-cols-4 text-center shrink-0">
          <div className="flex flex-col items-center text-[#C2410C]">
            <Building2 className="w-3 h-3" aria-hidden="true" />
            <span className="text-[7px] font-bold mt-0.5">Sites</span>
          </div>
          <div className="flex flex-col items-center text-[#78716C]">
            <History className="w-3 h-3" aria-hidden="true" />
            <span className="text-[7px] font-semibold mt-0.5">History</span>
          </div>
          <div className="flex flex-col items-center text-[#78716C]">
            <MessageSquare className="w-3 h-3" aria-hidden="true" />
            <span className="text-[7px] font-semibold mt-0.5">Messages</span>
          </div>
          <div className="flex flex-col items-center text-[#78716C]">
            <User className="w-3 h-3" aria-hidden="true" />
            <span className="text-[7px] font-semibold mt-0.5">Profile</span>
          </div>
        </div>
      </div>
    );
  }

  // FULL INTERACTIVE VARIANT (used inside TechnicianAppSection)
  const filteredSites =
    siteFilter === 'ALL'
      ? ASSIGNED_SITES
      : ASSIGNED_SITES.filter((s) => s.statusType === siteFilter);

  const filteredUnits =
    floorFilter === 'ALL'
      ? CHECKLIST_UNITS
      : CHECKLIST_UNITS.filter((u) => u.floor === floorFilter);

  return (
    <div
      data-testid="full-technician-app-mockup"
      className={`w-full aspect-[9/19] bg-[#FFF8F2] text-left flex flex-col justify-between overflow-hidden ${className}`}
    >
      {/* Unified TechnicianHeader (matches src/components/technician/TechnicianHeader.tsx) */}
      <div className="bg-white border-b border-[#E8D5C8] px-3 py-2.5 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          {screen > 0 ? (
            <button
              type="button"
              onClick={() => goToScreen(screen - 1)}
              aria-label="Back to previous screen"
              className="w-7 h-7 rounded-lg bg-[#FFF8F2] border border-[#E8D5C8] text-[#1C1917] flex items-center justify-center shrink-0 cursor-pointer hover:border-[#EA580C]"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          ) : null}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/brand/logo-tile-192.png"
            alt="VigilAMC"
            width={24}
            height={24}
            className="w-6 h-6 rounded-lg object-cover shrink-0"
          />
          <div className="min-w-0">
            <div className="font-display font-bold text-xs text-[#1C1917] leading-none">
              Vigil<span className="text-[#C2410C]">AMC</span>
            </div>
            <div className="text-[9px] text-[#5C524B] truncate mt-0.5">Apex Fire Safety</div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setIsOfflineMode((prev) => !prev)}
            className={`inline-flex items-center gap-1 px-2 py-1 rounded-full border text-[9px] font-bold cursor-pointer transition-colors ${
              isOfflineMode
                ? 'bg-[#FFFBEB] border-[#FDE68A] text-[#B45309]'
                : 'bg-[#ECFDF5] border-[#A7F3D0] text-[#047857]'
            }`}
            title="Tap to simulate offline basement outbox"
          >
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                isOfflineMode ? 'bg-[#D97706]' : 'bg-[#10B981]'
              }`}
            />
            <span>{isOfflineMode ? 'Offline · 3' : 'Synced'}</span>
          </button>

          <span className="relative w-7 h-7 rounded-lg bg-[#FFF8F2] border border-[#E8D5C8] flex items-center justify-center">
            <Bell className="w-3.5 h-3.5 text-[#C2410C]" aria-hidden="true" />
            <span className="absolute -top-1 -right-1 w-3.5 h-3.5 rounded-full bg-[#EA580C] text-white text-[8px] font-bold flex items-center justify-center ring-1 ring-white">
              2
            </span>
          </span>
        </div>
      </div>

      {/* SCREEN 0: MY SITES & OUTBOX */}
      {screen === 0 && (
        <div data-testid="tech-screen-home" className="p-3 space-y-3 flex-1 overflow-y-auto">
          {isOfflineMode && (
            <div className="px-2.5 py-1.5 rounded-xl bg-[#FFFBEB] border border-[#FDE68A] text-[9.5px] font-semibold text-[#92400E] flex items-center gap-1.5">
              <WifiOff className="w-3 h-3 shrink-0" aria-hidden="true" />
              <span>Basement mode active. 3 checks queued safely.</span>
            </div>
          )}

          <div className="flex items-center justify-between gap-2">
            <div>
              <div className="text-base font-extrabold text-[#1F1916] leading-tight">
                Hello, Rahul
              </div>
              <div className="text-[10.5px] text-[#5C524B] font-medium">3 assigned sites</div>
            </div>
            <span className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-[#ECFDF5] border border-[#A7F3D0] text-[9px] font-bold text-[#047857]">
              <MapPin className="w-2.5 h-2.5" aria-hidden="true" />
              GPS ±4m
            </span>
          </div>

          {/* 3 Summary Cards */}
          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => setSiteFilter((p) => (p === 'OVERDUE' ? 'ALL' : 'OVERDUE'))}
              className={`p-2 rounded-xl border text-left transition-colors cursor-pointer ${
                siteFilter === 'OVERDUE'
                  ? 'bg-[#FEF2F2] border-[#DC2626]'
                  : 'bg-white border-[#E8D5C8]'
              }`}
            >
              <div className="text-lg font-extrabold text-[#DC2626] leading-none tabular-nums">2</div>
              <div className="text-[9.5px] font-bold text-[#1F1916] mt-1.5">Overdue</div>
            </button>
            <button
              type="button"
              onClick={() => setSiteFilter((p) => (p === 'DUE_SOON' ? 'ALL' : 'DUE_SOON'))}
              className={`p-2 rounded-xl border text-left transition-colors cursor-pointer ${
                siteFilter === 'DUE_SOON'
                  ? 'bg-[#FFFBEB] border-[#D97706]'
                  : 'bg-white border-[#E8D5C8]'
              }`}
            >
              <div className="text-lg font-extrabold text-[#B45309] leading-none tabular-nums">5</div>
              <div className="text-[9.5px] font-bold text-[#1F1916] mt-1.5">Due Soon</div>
            </button>
            <button
              type="button"
              onClick={() => setIsOfflineMode((prev) => !prev)}
              className="p-2 rounded-xl bg-white border border-[#E8D5C8] text-left cursor-pointer"
            >
              <div className="text-lg font-extrabold text-[#44403C] leading-none tabular-nums">
                {isOfflineMode ? 3 : 0}
              </div>
              <div className="text-[9.5px] font-bold text-[#1F1916] mt-1.5">Pending</div>
            </button>
          </div>

          {/* Site Cards */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-extrabold text-[#1F1916]">My Assigned Sites</span>
              <span className="px-2 py-0.5 rounded-full bg-white border border-[#E8D5C8] text-[9.5px] font-bold text-[#1F1916]">
                {filteredSites.length} Sites
              </span>
            </div>

            {filteredSites.map((site) => (
              <div
                key={site.id}
                className="rounded-2xl bg-white border border-[#E8D5C8] p-3 space-y-2.5 shadow-2xs"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs font-extrabold text-[#1F1916] truncate">
                      {site.name}
                    </div>
                    <div className="text-[10px] text-[#5C524B] flex items-center gap-1 mt-0.5">
                      <MapPin className="w-3 h-3 text-[#D94E1F] shrink-0" aria-hidden="true" />
                      <span className="truncate">{site.area}</span>
                    </div>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[9px] font-bold shrink-0 border ${
                      site.statusType === 'OVERDUE'
                        ? 'bg-[#FEF2F2] text-[#DC2626] border-[#FECACA]'
                        : 'bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]'
                    }`}
                  >
                    {site.statusLabel}
                  </span>
                </div>

                <div className="flex items-center justify-between text-[10px] pt-1.5 border-t border-[#F3E6DD]">
                  <span className="font-bold text-[#1F1916]">{site.units} Equipment Units</span>
                  <span className="text-[#5C524B]">AMC Q4</span>
                </div>

                <button
                  type="button"
                  onClick={() => goToScreen(1)}
                  className="w-full py-2 px-3 rounded-xl bg-[#D94E1F] hover:bg-[#B83E14] text-white font-bold text-[11px] flex items-center justify-center gap-1 transition-colors cursor-pointer"
                >
                  <span>Start Inspection</span>
                  <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
                </button>

                <div className="grid grid-cols-2 gap-1.5">
                  <span className="py-1.5 rounded-lg bg-[#FDF2EB] border border-[#E8D5C8] text-[#1F1916] font-bold text-[9.5px] flex items-center justify-center gap-1">
                    <Navigation className="w-3 h-3 text-[#D94E1F]" aria-hidden="true" />
                    Directions
                  </span>
                  <span className="py-1.5 rounded-lg bg-[#FDF2EB] border border-[#E8D5C8] text-[#1F1916] font-bold text-[9.5px] flex items-center justify-center gap-1">
                    <Phone className="w-3 h-3 text-[#D94E1F]" aria-hidden="true" />
                    Call Site
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* SCREEN 1: FLOOR CHECKLISTS */}
      {screen === 1 && (
        <div data-testid="tech-screen-checklist" className="p-3 space-y-2.5 flex-1 overflow-y-auto">
          {/* Site Context + Guard Sign-Off */}
          <div className="rounded-xl bg-white border border-[#E8D5C8] p-2.5 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-[8.5px] font-bold uppercase tracking-wider text-[#C2410C]">
                Inspecting Premise
              </div>
              <div className="text-xs font-extrabold text-[#1C1917] truncate">
                Horizon IT Park
              </div>
            </div>
            <span className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#047857] text-white text-[9.5px] font-bold shrink-0">
              <PenTool className="w-3 h-3" aria-hidden="true" />
              Guard Sign-Off
            </span>
          </div>

          {/* Floor Filter Pills */}
          <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
            {(['ALL', 'Basement 1', 'Floor 1', 'Server Room'] as const).map((fl) => (
              <button
                key={fl}
                type="button"
                onClick={() => setFloorFilter(fl)}
                className={`px-2.5 py-1 rounded-lg text-[9.5px] font-bold whitespace-nowrap border transition-colors cursor-pointer ${
                  floorFilter === fl
                    ? 'bg-[#C2410C] text-white border-[#C2410C]'
                    : 'bg-white text-[#44403C] border-[#E8D5C8]'
                }`}
              >
                {fl === 'ALL' ? 'All Units (48)' : fl}
              </button>
            ))}
          </div>

          {/* Equipment Checklist Cards */}
          <div className="space-y-2">
            {filteredUnits.map((unit) => (
              <div
                key={unit.tag}
                className="rounded-xl bg-white border border-[#E8D5C8] p-2.5 space-y-2 shadow-2xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <span className="font-mono font-extrabold text-xs text-[#1C1917]">
                      {unit.tag}
                    </span>
                    <span className="px-1.5 py-0.5 rounded bg-[#FFF0E6] border border-[#FED7AA] text-[9px] font-bold text-[#C2410C]">
                      {unit.capacity}
                    </span>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[8.5px] font-extrabold border ${
                      unit.status === 'OVERDUE'
                        ? 'bg-[#FEF2F2] text-[#DC2626] border-[#FECACA]'
                        : unit.status === 'DONE'
                        ? 'bg-[#ECFDF5] text-[#047857] border-[#A7F3D0]'
                        : 'bg-[#FFFBEB] text-[#B45309] border-[#FDE68A]'
                    }`}
                  >
                    {unit.status === 'DONE' ? 'DONE' : unit.status}
                  </span>
                </div>

                <div className="text-[10px] text-[#5C524B] leading-snug">{unit.location}</div>

                <button
                  type="button"
                  onClick={() => goToScreen(2)}
                  className="w-full py-2 px-3 rounded-lg bg-[#C2410C] hover:bg-[#9A3412] text-white text-[10px] font-bold flex items-center justify-between transition-colors cursor-pointer"
                >
                  <span>MARK SERVICED · 6-Sec Inspection</span>
                  <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* SCREEN 2: GPS PHOTO & VOICE INSPECTION */}
      {screen === 2 && (
        <div data-testid="tech-screen-capture" className="p-3 space-y-2.5 flex-1 overflow-y-auto">
          <div className="rounded-2xl bg-white border border-[#E8D5C8] p-3 space-y-2.5 shadow-xs">
            <div className="pb-2 border-b border-[#FED7AA]/70">
              <div className="text-[9px] font-mono font-extrabold text-[#C2410C]">
                EXT-104 · 6 KG ABC POWDER
              </div>
              <div className="text-xs font-extrabold text-[#1C1917] leading-snug mt-0.5">
                Basement 1, DG Set &amp; Pump Room
              </div>
            </div>

            {/* Pass / Fail Toggle */}
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setInspectionResult('PASS')}
                className={`py-2.5 px-2 rounded-xl border font-bold text-[11px] flex flex-col items-center gap-1 transition-colors cursor-pointer ${
                  inspectionResult === 'PASS'
                    ? 'bg-[#047857] text-white border-[#047857]'
                    : 'bg-white text-[#44403C] border-[#E8D5C8]'
                }`}
              >
                <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                <span>Passed</span>
              </button>
              <button
                type="button"
                onClick={() => setInspectionResult('FAIL')}
                className={`py-2.5 px-2 rounded-xl border font-bold text-[11px] flex flex-col items-center gap-1 transition-colors cursor-pointer ${
                  inspectionResult === 'FAIL'
                    ? 'bg-[#DC2626] text-white border-[#DC2626]'
                    : 'bg-white text-[#44403C] border-[#E8D5C8]'
                }`}
              >
                <AlertTriangle className="w-4 h-4" aria-hidden="true" />
                <span>Failed</span>
              </button>
            </div>

            {/* GPS-Stamped Live Photo Preview */}
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[9px] font-bold uppercase tracking-wider text-[#44403C]">
                <span>GPS-Stamped Camera Proof</span>
                <span className="text-[#047857] inline-flex items-center gap-0.5">
                  <Camera className="w-2.5 h-2.5" aria-hidden="true" /> Captured
                </span>
              </div>
              <div className="relative aspect-[16/10] w-full rounded-xl overflow-hidden border border-[#FED7AA]">
                <Image
                  src={heroTechnician}
                  alt="Stamped inspection photograph of extinguisher gauge"
                  fill
                  sizes="260px"
                  className="object-cover object-[70%_30%]"
                />
                <div className="absolute inset-x-0 bottom-0 bg-[#1C1917]/80 px-2 py-1.5 text-[8px] font-mono text-white leading-tight">
                  <div className="flex items-center justify-between">
                    <span>EXT-104 · 06 Dec 2026 10:24 IST</span>
                    <span className="text-[#6EE7B7] font-bold">±4m GPS</span>
                  </div>
                  <div className="text-white/85">28.6279° N, 77.3649° E · Horizon IT Park</div>
                </div>
              </div>
            </div>

            {/* Voice-to-Text Remarks (Pan-India UI: Mic input, no EN/HI toggle) */}
            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-bold text-[#1C1917]">Technician Remarks</span>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-[#FFF0E6] border border-[#FED7AA] text-[9px] font-bold text-[#C2410C]">
                  <Mic className="w-2.5 h-2.5" aria-hidden="true" />
                  Voice Mic
                </span>
              </div>
              <div className="rounded-lg bg-[#FFF8F2] border border-[#E8D5C8] px-2.5 py-1.5 text-[10px] text-[#44403C] leading-snug">
                {inspectionResult === 'PASS'
                  ? 'Pressure gauge in green zone (14.5 bar). Seal and hose nozzle intact.'
                  : 'Low pressure reading on gauge. Cylinder tagged for workshop refill.'}
              </div>
            </div>

            {/* Submit CTA */}
            <button
              type="button"
              onClick={() => setSubmittedNotice(true)}
              className={`w-full py-2.5 px-3 rounded-xl text-white font-bold text-[11px] flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                submittedNotice
                  ? 'bg-[#059669]'
                  : inspectionResult === 'PASS'
                  ? 'bg-[#047857] hover:bg-[#065F46]'
                  : 'bg-[#C2410C] hover:bg-[#9A3412]'
              }`}
            >
              <Check className="w-3.5 h-3.5" aria-hidden="true" />
              <span>
                {submittedNotice
                  ? isOfflineMode
                    ? 'Saved to Offline Outbox'
                    : 'Inspection Synced Live'
                  : inspectionResult === 'PASS'
                  ? 'Submit Inspection (PASS)'
                  : 'Log Defect & Repair (FAIL)'}
              </span>
            </button>
          </div>
        </div>
      )}

      {/* Bottom Field Navigation Bar */}
      <div className="bg-white border-t border-[#E8D5C8] px-3 py-1.5 grid grid-cols-4 text-center shrink-0">
        <button
          type="button"
          onClick={() => goToScreen(0)}
          className={`flex flex-col items-center cursor-pointer ${
            screen === 0 ? 'text-[#C2410C]' : 'text-[#78716C]'
          }`}
        >
          <Building2 className="w-3.5 h-3.5" aria-hidden="true" />
          <span className="text-[8px] font-bold mt-0.5">Sites</span>
        </button>
        <button
          type="button"
          onClick={() => goToScreen(1)}
          className={`flex flex-col items-center cursor-pointer ${
            screen === 1 ? 'text-[#C2410C]' : 'text-[#78716C]'
          }`}
        >
          <History className="w-3.5 h-3.5" aria-hidden="true" />
          <span className="text-[8px] font-bold mt-0.5">Checklist</span>
        </button>
        <button
          type="button"
          onClick={() => goToScreen(2)}
          className={`flex flex-col items-center cursor-pointer ${
            screen === 2 ? 'text-[#C2410C]' : 'text-[#78716C]'
          }`}
        >
          <Camera className="w-3.5 h-3.5" aria-hidden="true" />
          <span className="text-[8px] font-bold mt-0.5">Proof</span>
        </button>
        <div className="flex flex-col items-center text-[#78716C]">
          <User className="w-3.5 h-3.5" aria-hidden="true" />
          <span className="text-[8px] font-semibold mt-0.5">Profile</span>
        </div>
      </div>
    </div>
  );
}

export default TechnicianAppMockup;
