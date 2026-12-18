import React from 'react';

export interface BlogEditorialCoverProps {
  slug: string;
  title: string;
  category?: string;
  fallbackSrc?: string;
  alt?: string;
  priority?: boolean;
  variant?: 'bento-primary' | 'bento-secondary' | 'card' | 'hero';
  className?: string;
}

interface ProductVisualSpec {
  kind: 'product';
  screenshotSrc: string;
  chipLabel: string;
  accentTone: 'flame' | 'amber' | 'copper';
}

interface IllustrationSpec {
  kind: 'illustration';
  src: string;
}

type EditorialCoverSpec = ProductVisualSpec | IllustrationSpec;

const EDITORIAL_COVER_MAP: Record<string, EditorialCoverSpec> = {
  // 12 Sculpted 3D Liquid Glass Editorial Illustrations
  'how-to-stop-false-fire-alarms-indian-buildings-is-2189': {
    kind: 'illustration',
    src: '/images/blog/editorial/false-alarms-sensor.webp',
  },
  'fire-insurance-claim-rejected-fire-safety-compliance-india': {
    kind: 'illustration',
    src: '/images/blog/editorial/insurance-compliance-shield.webp',
  },
  'what-modern-businesses-should-know-about-24-7-security-monitoring': {
    kind: 'illustration',
    src: '/images/blog/editorial/security-monitoring-radar.webp',
  },
  'fire-mock-drill-evacuation-procedure-india-nbc-2016': {
    kind: 'illustration',
    src: '/images/blog/editorial/mock-drill-evacuation.webp',
  },
  'fire-pump-hydrant-test-schedule-india': {
    kind: 'illustration',
    src: '/images/blog/editorial/pump-hydrant-schedule.webp',
  },
  'fire-noc-renewal-process-india-state-rules-checklist': {
    kind: 'illustration',
    src: '/images/blog/editorial/fire-noc-renewal.webp',
  },
  'fire-alarm-system-maintenance-checklist-is-2189-india': {
    kind: 'illustration',
    src: '/images/blog/editorial/alarm-panel-is2189.webp',
  },
  'fire-pump-room-hydrant-sprinkler-maintenance-checklist-india': {
    kind: 'illustration',
    src: '/images/blog/editorial/pump-room-sprinkler.webp',
  },
  'fire-safety-inspection-document-checklist': {
    kind: 'illustration',
    src: '/images/blog/editorial/inspection-document-checklist.webp',
  },
  'fire-extinguisher-types-and-classes-india': {
    kind: 'illustration',
    src: '/images/blog/editorial/extinguisher-classes.webp',
  },
  'hydrotesting-fire-extinguishers-intervals-process': {
    kind: 'illustration',
    src: '/images/blog/editorial/hydrotesting-pressure.webp',
  },
  'is-2190-fire-extinguisher-maintenance-checklist': {
    kind: 'illustration',
    src: '/images/blog/editorial/is2190-maintenance.webp',
  },

  // 5 Real Un-Distorted VigilAMC Product UI Showcase Plates
  'beyond-whatsapp-excel-offline-first-fire-safety-compliance': {
    kind: 'product',
    screenshotSrc: '/images/help/tech-tasks-schedule.png',
    chipLabel: 'Offline Basement Checklist',
    accentTone: 'flame',
  },
  'manage-fire-amc-renewals-refilling-hpt-revenue-india': {
    kind: 'product',
    screenshotSrc: '/images/help/admin-compliance-cycles.png',
    chipLabel: '30 / 15 / 7d Renewal Cycles',
    accentTone: 'amber',
  },
  'fire-safety-amc-contract-scope-pricing-guide-india': {
    kind: 'product',
    screenshotSrc: '/images/help/admin-dashboard-overview.png',
    chipLabel: 'AMC Portfolio Workspace',
    accentTone: 'copper',
  },
  'gps-photo-proof-field-fire-inspections': {
    kind: 'product',
    screenshotSrc: '/images/help/admin-dispatch-automation.png',
    chipLabel: 'GPS & Camera Verification',
    accentTone: 'flame',
  },
  'form-b-fire-safety-compliance-india': {
    kind: 'product',
    screenshotSrc: '/images/help/admin-profile-branding.png',
    chipLabel: 'Licensed Form B Letterhead',
    accentTone: 'copper',
  },
};

export function BlogEditorialCover({
  slug,
  title,
  fallbackSrc,
  alt,
  priority = false,
  variant = 'card',
  className = '',
}: BlogEditorialCoverProps) {
  const spec = EDITORIAL_COVER_MAP[slug];
  const resolvedAlt = alt || title;
  const imgLoading = priority ? ('eager' as const) : ('lazy' as const);
  const imgFetchPriority = priority ? ('high' as const) : undefined;

  if (spec?.kind === 'product') {
    const radialBg =
      spec.accentTone === 'amber'
        ? 'radial-gradient(circle at 18% 20%, rgba(254, 215, 170, 0.72) 0%, transparent 56%), radial-gradient(circle at 84% 78%, rgba(251, 146, 60, 0.28) 0%, transparent 56%), linear-gradient(145deg, #FFF9F3 0%, #FFF3E6 52%, #FFFAF5 100%)'
        : spec.accentTone === 'copper'
        ? 'radial-gradient(circle at 82% 18%, rgba(254, 215, 170, 0.72) 0%, transparent 55%), radial-gradient(circle at 18% 82%, rgba(234, 88, 12, 0.18) 0%, transparent 56%), linear-gradient(145deg, #FFFDFB 0%, #FFF4EA 54%, #FFF9F3 100%)'
        : 'radial-gradient(circle at 50% 15%, rgba(254, 215, 170, 0.68) 0%, transparent 58%), radial-gradient(circle at 85% 85%, rgba(234, 88, 12, 0.22) 0%, transparent 55%), linear-gradient(145deg, #FFFBF7 0%, #FFF2E5 54%, #FFF9F4 100%)';

    const paddingCls =
      variant === 'hero'
        ? 'p-5 sm:p-9 lg:p-12'
        : variant === 'bento-primary'
        ? 'p-5 sm:p-8'
        : 'p-3.5 sm:p-4';

    return (
      <div
        className={`relative w-full h-full overflow-hidden select-none ${className}`}
        style={{ background: radialBg }}
      >
        {/* Abstract refractive concentric glass rings */}
        <svg
          viewBox="0 0 800 450"
          fill="none"
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 w-full h-full object-cover opacity-80"
        >
          <circle
            cx="650"
            cy="90"
            r="170"
            stroke="rgba(234, 88, 12, 0.13)"
            strokeWidth="1.5"
          />
          <circle
            cx="650"
            cy="90"
            r="118"
            stroke="rgba(194, 65, 12, 0.18)"
            strokeDasharray="5 7"
            strokeWidth="1.25"
          />
          <circle
            cx="140"
            cy="370"
            r="160"
            stroke="rgba(234, 88, 12, 0.11)"
            strokeWidth="1.5"
          />
          <defs>
            <linearGradient id={`glass-orb-${slug}`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="rgba(255,255,255,0.88)" />
              <stop offset="100%" stopColor="rgba(254,215,170,0.34)" />
            </linearGradient>
          </defs>
          <circle cx="96" cy="92" r="36" fill={`url(#glass-orb-${slug})`} />
          <circle cx="712" cy="348" r="46" fill={`url(#glass-orb-${slug})`} />
        </svg>

        {/* Framed un-distorted real VigilAMC product UI window */}
        <div
          className={`blog-cover-zoom relative z-10 w-full h-full flex items-center justify-center ${paddingCls} group-hover:scale-[1.035]`}
        >
          <div className="relative w-full h-full max-h-full rounded-[16px] bg-white/85 backdrop-blur-md border border-white/95 shadow-[inset_0_1px_0_rgba(255,255,255,1),0_20px_44px_-18px_rgba(28,25,23,0.20),0_0_0_1px_rgba(234,88,12,0.12)] overflow-hidden flex flex-col">
            {/* Minimal frosted window chrome bar */}
            <div className="h-6 px-3 bg-gradient-to-b from-white to-[#FFF7F0] border-b border-[#FED7AA]/55 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-[#EA580C]/75" />
                <span className="w-2 h-2 rounded-full bg-[#FDBA74]" />
                <span className="w-2 h-2 rounded-full bg-[#E7E5E4]" />
              </div>
              <span className="font-mono text-[9.5px] font-semibold text-[#9A3412]/80 tracking-tight truncate max-w-[180px]">
                {spec.chipLabel}
              </span>
            </div>

            {/* Un-distorted screenshot container using object-contain */}
            <div className="relative flex-1 min-h-0 w-full bg-[#FDF8F4] flex items-center justify-center p-1.5 overflow-hidden">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={spec.screenshotSrc}
                alt={resolvedAlt}
                width={1280}
                height={720}
                loading={imgLoading}
                fetchPriority={imgFetchPriority}
                decoding="async"
                className="max-w-full max-h-full w-auto h-auto object-contain rounded-[10px]"
              />
            </div>
          </div>
        </div>
      </div>
    );
  }

  const imageSrc =
    spec?.kind === 'illustration'
      ? spec.src
      : fallbackSrc || '/images/blog/editorial/false-alarms-sensor.webp';

  const isCompactBento = variant === 'bento-secondary';

  return (
    <div
      className={`relative w-full h-full overflow-hidden bg-[#F7EFE8] ${className}`}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={imageSrc}
        alt={resolvedAlt}
        width={1280}
        height={720}
        loading={imgLoading}
        fetchPriority={imgFetchPriority}
        decoding={priority ? 'sync' : 'async'}
        className={
          isCompactBento
            ? 'blog-cover-zoom w-full h-full object-contain scale-[1.12] block group-hover:scale-[1.17]'
            : 'blog-cover-zoom w-full h-full object-cover block group-hover:scale-[1.045]'
        }
      />
      {/* Subtle top-edge inner glass highlight */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 ring-1 ring-inset ring-white/55"
      />
    </div>
  );
}
