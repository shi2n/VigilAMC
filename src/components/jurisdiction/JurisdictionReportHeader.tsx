'use client';

import React from 'react';
import { AlertTriangle, FileCheck2, ShieldAlert } from 'lucide-react';

interface JurisdictionReportHeaderProps {
  jurisdiction: {
    supported: boolean;
    stateCode: string | null;
    stateName: string | null;
    title: string;
    subtitle: string;
    templateKey: string;
    isStatutory: boolean;
    isDraft: boolean;
    draftReason: string | null;
    banner: string | null;
    disclaimer: string;
    period: { label: string };
    dueDateLabel: string | null;
    rulesVersion: string;
    warnings: string[];
    statutoryText?: {
      heading?: string;
      subheading?: string;
      body?: string[];
      status?: string;
    } | null;
  };
}

export function JurisdictionReportHeader({
  jurisdiction,
}: JurisdictionReportHeaderProps) {
  return (
    <div
      data-testid="jurisdiction-v2-report-header"
      className="mb-5 p-4 sm:p-5 rounded-2xl bg-white border-2 border-[#FED7AA] space-y-3 print:border print:rounded-none"
    >
      {jurisdiction.isDraft && (
        <div className="px-3 py-2 rounded-xl bg-amber-100 border border-amber-400 text-amber-900 text-xs font-extrabold text-center">
          {jurisdiction.draftReason || 'DRAFT — wording not yet verified'}
        </div>
      )}

      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <span className="inline-flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-wider text-[#EA580C]">
            <FileCheck2 className="w-3.5 h-3.5" />
            {jurisdiction.isStatutory
              ? `${jurisdiction.stateName} Statutory Filing · ${jurisdiction.templateKey}`
              : jurisdiction.supported
                ? `${jurisdiction.stateName} Maintenance Record`
                : 'Private Service Record'}
          </span>
          <h1 className="text-lg sm:text-xl font-black text-[#1C1917] mt-0.5">
            {jurisdiction.title}
          </h1>
          <p className="text-xs text-[#44403C] mt-0.5">{jurisdiction.subtitle}</p>
        </div>
        <div className="text-right text-[11px] text-[#44403C]">
          <div className="font-bold text-[#1C1917]">
            Period: {jurisdiction.period.label}
          </div>
          <div>
            Next Due: {jurisdiction.dueDateLabel || 'Not set'} · Rules{' '}
            {jurisdiction.rulesVersion}
          </div>
        </div>
      </div>

      {jurisdiction.banner && (
        <div className="p-2.5 rounded-xl bg-[#FFF8F2] border border-[#FED7AA] text-xs font-semibold text-[#1C1917] flex items-start gap-2">
          <ShieldAlert className="w-4 h-4 text-[#EA580C] shrink-0 mt-0.5" />
          <span>{jurisdiction.banner}</span>
        </div>
      )}

      {jurisdiction.templateKey === 'MH_FORM_B_V1' && jurisdiction.statutoryText && (
        <div className="p-3.5 rounded-xl bg-[#FFF8F2] border border-[#EA580C]/40 space-y-2 text-xs text-[#1C1917]">
          {jurisdiction.statutoryText.heading && (
            <p className="font-black text-center">{jurisdiction.statutoryText.heading}</p>
          )}
          {jurisdiction.statutoryText.subheading && (
            <p className="italic text-center text-[#44403C]">
              {jurisdiction.statutoryText.subheading}
            </p>
          )}
          {(jurisdiction.statutoryText.body || []).map((para, i) => (
            <p key={i} className="leading-relaxed">
              {para}
            </p>
          ))}
        </div>
      )}

      {jurisdiction.warnings.length > 0 && (
        <div className="space-y-1">
          {jurisdiction.warnings.map((w, i) => (
            <p
              key={i}
              className="text-[11px] text-amber-900 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5 flex items-start gap-1.5"
            >
              <AlertTriangle className="w-3.5 h-3.5 text-[#D97706] shrink-0 mt-0.5" />
              <span>{w}</span>
            </p>
          ))}
        </div>
      )}

      <p className="text-[11px] text-[#44403C] border-t border-stone-200 pt-2">
        {jurisdiction.disclaimer}
      </p>
    </div>
  );
}
