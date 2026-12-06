'use client';

import React, { useState } from 'react';
import {
  ShieldCheck,
  Building2,
  Flame,
  FileCheck2,
  MailCheck,
  ChevronDown,
  ChevronUp,
  CheckCircle2,
  Clock,
  MapPin,
} from 'lucide-react';

interface ClientPortalMockupProps {
  variant?: 'compact' | 'full';
  className?: string;
}

const PORTAL_BUILDINGS = [
  {
    id: 'tower-ab',
    name: 'Tower A & B (Main Complex)',
    address: 'Plot 14, Sector 62, Noida',
    total: 164,
    ok: 162,
    dueSoon: 2,
    expired: 0,
    lastVisit: '04 Dec 2026 · GPS Verified',
    ref: 'FORM-B/2026/Q4-108',
    acknowledged: true,
  },
  {
    id: 'pump-annex',
    name: 'Basement Pump House & Annex',
    address: 'B1-B2 Utility Block',
    total: 76,
    ok: 74,
    dueSoon: 2,
    expired: 0,
    lastVisit: '03 Dec 2026 · GPS Verified',
    ref: 'FORM-B/2026/Q4-109',
    acknowledged: false,
  },
];

export function ClientPortalMockup({
  variant = 'full',
  className = '',
}: ClientPortalMockupProps) {
  const [expandedId, setExpandedId] = useState<string>('tower-ab');
  const [signedIds, setSignedIds] = useState<Record<string, boolean>>({
    'tower-ab': true,
    'pump-annex': false,
  });

  if (variant === 'compact') {
    return (
      <div
        data-testid="client-portal-mockup-compact"
        className={`w-full bg-[#FFF8F2] p-3 space-y-2.5 text-left select-none ${className}`}
      >
        {/* White-label Agency Header */}
        <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#FED7AA]/70">
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-6 h-6 rounded-lg bg-[#FFF0E6] border border-[#FED7AA] flex items-center justify-center text-[#C2410C] shrink-0">
              <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <div className="text-[10.5px] font-extrabold text-[#1C1917] truncate">
                Horizon IT Park
              </div>
              <div className="text-[8.5px] text-[#44403C] truncate">
                Serviced by Apex Fire Safety
              </div>
            </div>
          </div>
          <span className="px-2 py-0.5 rounded-full bg-[#D1FAE5] text-[#065F46] text-[9px] font-extrabold shrink-0">
            98% Ready
          </span>
        </div>

        {/* Compliance Progress Bar */}
        <div className="space-y-1">
          <div className="flex items-center justify-between text-[8.5px] font-semibold text-[#44403C]">
            <span>240 Registered Fire Assets</span>
            <span className="text-[#047857] font-bold">236 OK · 4 Due</span>
          </div>
          <div className="w-full h-1.5 rounded-full bg-[#E7E5E4] overflow-hidden">
            <div className="h-full bg-[#059669] rounded-full" style={{ width: '98%' }} />
          </div>
        </div>

        {/* Mini Metrics Strip */}
        <div className="grid grid-cols-3 gap-1.5">
          <div className="rounded-lg bg-white p-2 border border-[#059669]/35">
            <div className="text-[8px] font-bold text-[#44403C]">VERIFIED</div>
            <div className="text-xs font-extrabold text-[#047857] tabular-nums">236</div>
          </div>
          <div className="rounded-lg bg-white p-2 border border-[#D97706]/35">
            <div className="text-[8px] font-bold text-[#44403C]">DUE SOON</div>
            <div className="text-xs font-extrabold text-[#B45309] tabular-nums">4</div>
          </div>
          <div className="rounded-lg bg-white p-2 border border-[#DC2626]/35">
            <div className="text-[8px] font-bold text-[#44403C]">EXPIRED</div>
            <div className="text-xs font-extrabold text-[#B91C1C] tabular-nums">0</div>
          </div>
        </div>

        {/* Form B Receipt Pill */}
        <div className="rounded-lg bg-white px-2.5 py-2 border border-[#FED7AA] flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-[9.5px] font-bold text-[#1C1917] truncate">
            <FileCheck2 className="w-3.5 h-3.5 text-[#C2410C] shrink-0" aria-hidden="true" />
            <span className="truncate">Form B · Q4 Audit PDF</span>
          </span>
          <span className="text-[9px] font-extrabold text-[#047857] shrink-0">Receipt Signed</span>
        </div>
      </div>
    );
  }

  return (
    <div
      data-testid="full-client-portal-mockup"
      className={`w-full bg-[#FFF8F2] text-left overflow-hidden ${className}`}
    >
      {/* Top White-Label Agency Bar (matches src/app/portal/page.tsx) */}
      <div className="bg-white/95 border-b border-[#FED7AA]/80 px-4 sm:px-5 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-[#FFF0E6] border border-[#FED7AA] flex items-center justify-center font-extrabold text-sm text-[#C2410C] shrink-0">
            AF
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-xs sm:text-sm font-extrabold text-[#1C1917] truncate">
                Apex Fire Safety Services
              </span>
              <span className="px-2 py-0.5 rounded-full bg-[#FFF0E6] border border-[#FED7AA] text-[#C2410C] text-[9px] font-bold uppercase tracking-wider">
                Verified Agency
              </span>
            </div>
            <p className="text-[10.5px] text-[#78716C] truncate">
              Client Compliance &amp; Form B Delivery Portal
            </p>
          </div>
        </div>

        <div className="text-right">
          <div className="text-xs font-bold text-[#1C1917]">Suresh Menon</div>
          <div className="text-[10px] text-[#78716C]">Horizon IT Park Facility Head</div>
        </div>
      </div>

      {/* Main Portal Body */}
      <div className="p-4 sm:p-5 space-y-4">
        {/* Portfolio Summary Strip (4 Cards matching src/app/portal/page.tsx) */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          <div className="rounded-xl bg-white border border-[#FED7AA]/80 p-3 space-y-0.5">
            <div className="text-[9.5px] font-bold uppercase tracking-wider text-[#78716C] flex items-center gap-1">
              <Building2 className="w-3 h-3 text-[#EA580C]" aria-hidden="true" />
              Sites
            </div>
            <div className="text-lg font-extrabold text-[#1C1917] tabular-nums">3</div>
            <div className="text-[9.5px] text-[#78716C]">Active buildings</div>
          </div>

          <div className="rounded-xl bg-white border border-[#FED7AA]/80 p-3 space-y-0.5">
            <div className="text-[9.5px] font-bold uppercase tracking-wider text-[#78716C] flex items-center gap-1">
              <Flame className="w-3 h-3 text-[#EA580C]" aria-hidden="true" />
              Assets
            </div>
            <div className="text-lg font-extrabold text-[#1C1917] tabular-nums">240</div>
            <div className="text-[9.5px] text-[#78716C]">Tracked units</div>
          </div>

          <div className="rounded-xl bg-white border border-[#059669]/35 p-3 space-y-1">
            <div className="text-[9.5px] font-bold uppercase tracking-wider text-[#78716C] flex items-center gap-1">
              <ShieldCheck className="w-3 h-3 text-[#059669]" aria-hidden="true" />
              Compliance
            </div>
            <div className="flex items-baseline gap-1.5">
              <span className="text-lg font-extrabold text-[#059669] tabular-nums leading-none">
                98%
              </span>
              <span className="text-[10px] font-bold text-[#059669]">Ready</span>
            </div>
            <div className="w-full h-1.5 rounded-full bg-[#E5E7EB] overflow-hidden">
              <div className="h-full bg-[#059669] rounded-full" style={{ width: '98%' }} />
            </div>
          </div>

          <div className="rounded-xl bg-white border border-[#FDE68A] p-3 space-y-0.5">
            <div className="text-[9.5px] font-bold uppercase tracking-wider text-[#78716C] flex items-center gap-1">
              <Clock className="w-3 h-3 text-[#D97706]" aria-hidden="true" />
              Due Soon
            </div>
            <div className="text-lg font-extrabold text-[#B45309] tabular-nums">4</div>
            <div className="text-[9.5px] text-[#78716C]">Scheduled in 30d</div>
          </div>
        </div>

        {/* Interactive Building Compliance Accordion + Receipt Sign-Off */}
        <div className="space-y-2.5">
          {PORTAL_BUILDINGS.map((b) => {
            const open = expandedId === b.id;
            const isSigned = signedIds[b.id];
            return (
              <div
                key={b.id}
                className="rounded-2xl bg-white border border-[#E7E5E4] overflow-hidden shadow-2xs"
              >
                <button
                  type="button"
                  onClick={() => setExpandedId(open ? '' : b.id)}
                  className="w-full p-3.5 flex flex-wrap items-center justify-between gap-2 text-left hover:bg-[#FFFDFB] transition-colors cursor-pointer"
                >
                  <div className="min-w-0">
                    <div className="text-xs sm:text-sm font-extrabold text-[#1C1917]">{b.name}</div>
                    <div className="text-[10.5px] text-[#44403C] flex items-center gap-1 mt-0.5">
                      <MapPin className="w-3 h-3 text-[#C2410C] shrink-0" aria-hidden="true" />
                      <span>
                        {b.total} units · {b.lastVisit}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="px-2 py-0.5 rounded-lg bg-[#D1FAE5] text-[#065F46] text-[10px] font-bold tabular-nums">
                      {b.ok} OK
                    </span>
                    <span className="px-2 py-0.5 rounded-lg bg-[#FEF3C7] text-[#92400E] text-[10px] font-bold tabular-nums">
                      {b.dueSoon} Due
                    </span>
                    {open ? (
                      <ChevronUp className="w-4 h-4 text-[#78716C]" aria-hidden="true" />
                    ) : (
                      <ChevronDown className="w-4 h-4 text-[#78716C]" aria-hidden="true" />
                    )}
                  </div>
                </button>

                {open && (
                  <div className="px-3.5 pb-3.5 pt-2 border-t border-[#F3E6DD] bg-[#FFF8F2]/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-start gap-2.5">
                      <span className="w-8 h-8 rounded-lg bg-white border border-[#FED7AA] flex items-center justify-center text-[#C2410C] shrink-0">
                        <FileCheck2 className="w-4 h-4" aria-hidden="true" />
                      </span>
                      <div>
                        <div className="text-xs font-bold text-[#1C1917]">
                          Form B Report · Ref #{b.ref}
                        </div>
                        <div className="text-[10.5px] text-[#44403C] flex items-center gap-1 mt-0.5">
                          {isSigned ? (
                            <>
                              <MailCheck className="w-3.5 h-3.5 text-[#047857]" aria-hidden="true" />
                              <span>Receipt acknowledged by Facility Manager</span>
                            </>
                          ) : (
                            <>
                              <CheckCircle2 className="w-3.5 h-3.5 text-[#D97706]" aria-hidden="true" />
                              <span>Ready for digital delivery acknowledgment</span>
                            </>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          setSignedIds((prev) => ({ ...prev, [b.id]: true }))
                        }
                        className={`px-3 py-1.5 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                          isSigned
                            ? 'bg-[#ECFDF5] text-[#047857] border border-[#A7F3D0]'
                            : 'bg-[#C2410C] hover:bg-[#9A3412] text-white'
                        }`}
                      >
                        {isSigned ? 'Receipt Signed' : 'Sign Delivery Receipt'}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export default ClientPortalMockup;
