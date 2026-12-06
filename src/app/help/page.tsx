import React, { Suspense } from 'react';
import { HelpGuideClient } from '@/components/help/HelpGuideClient';

function HelpGuideFallback() {
  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-16 space-y-6">
      <div className="h-10 w-64 rounded-xl bg-[#FFF4EC] animate-pulse mx-auto" />
      <div className="h-5 w-96 max-w-full rounded-lg bg-[#FFF8F2] animate-pulse mx-auto" />
      <div className="h-12 max-w-2xl rounded-2xl bg-[#FFF8F2] animate-pulse mx-auto" />
      <div className="space-y-3 pt-4">
        <div className="h-24 rounded-2xl bg-[#FFF8F2] animate-pulse" />
        <div className="h-24 rounded-2xl bg-[#FFF8F2] animate-pulse" />
        <div className="h-24 rounded-2xl bg-[#FFF8F2] animate-pulse" />
      </div>
    </div>
  );
}

export default function HelpPage() {
  return (
    <Suspense fallback={<HelpGuideFallback />}>
      <HelpGuideClient />
    </Suspense>
  );
}
