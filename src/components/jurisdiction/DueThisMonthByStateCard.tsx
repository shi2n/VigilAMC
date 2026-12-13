'use client';

import React, { useMemo } from 'react';
import { CalendarClock, MapPin } from 'lucide-react';
import { computeDueThisMonthByState } from '@/lib/jurisdiction/due-summary';

interface DueThisMonthByStateCardProps {
  buildings: any[];
  onSelectBuilding?: (buildingId: string) => void;
}

export function DueThisMonthByStateCard({
  buildings,
  onSelectBuilding,
}: DueThisMonthByStateCardProps) {
  const summaries = useMemo(
    () => computeDueThisMonthByState(buildings || [], new Date()),
    [buildings]
  );

  const totalDue = summaries.reduce((sum, s) => sum + s.dueThisMonthCount, 0);

  return (
    <div
      data-testid="due-this-month-by-state"
      className="glass-panel rounded-2xl p-4 sm:p-5 border border-[#FED7AA]/80 space-y-3"
    >
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2">
          <CalendarClock className="w-4 h-4 text-[#EA580C]" />
          <h3 className="text-sm font-bold text-[#1C1917]">
            Filings Due This Month (By State)
          </h3>
        </div>
        <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-[#FFF8F2] text-[#C2410C] border border-[#FED7AA] tabular-nums">
          {totalDue} due this month
        </span>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
        {summaries.map((s) => (
          <div
            key={s.stateCode}
            className={`p-2.5 rounded-xl border text-left transition-colors ${
              s.dueThisMonthCount > 0
                ? 'bg-[#FFF8F2] border-[#EA580C]/50'
                : 'bg-white/70 border-stone-200'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-extrabold text-[#1C1917]">
                {s.stateCode}
              </span>
              <MapPin className="w-3 h-3 text-[#EA580C]" />
            </div>
            <div className="text-[10px] text-[#44403C] truncate">{s.stateName}</div>
            <div
              className={`text-lg font-black tabular-nums mt-1 ${
                s.dueThisMonthCount > 0 ? 'text-[#EA580C]' : 'text-stone-400'
              }`}
            >
              {s.dueThisMonthCount}
            </div>
            {s.buildings.slice(0, 2).map((b) => (
              <button
                key={b.id}
                type="button"
                onClick={() => onSelectBuilding?.(b.id)}
                className="block w-full text-left text-[10px] text-[#44403C] hover:text-[#EA580C] truncate cursor-pointer"
                title={`${b.name} — Due ${b.dueDateLabel}`}
              >
                {b.name}
              </button>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
