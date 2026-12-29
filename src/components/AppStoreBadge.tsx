'use client';

import React from 'react';
import { toast } from 'sonner';
import { SITE_CONFIG } from '@/lib/siteConfig';

interface AppStoreBadgeProps {
  className?: string;
  theme?: 'dark' | 'light';
  size?: 'sm' | 'md' | 'lg';
  comingSoon?: boolean;
}

export function AppStoreBadge({
  className = '',
  theme = 'dark',
  size = 'md',
  comingSoon = false,
}: AppStoreBadgeProps) {
  const heightClasses = {
    sm: 'h-9',
    md: 'h-10',
    lg: 'h-12',
  }[size];

  const baseClasses = `inline-flex items-center gap-2.5 px-3.5 py-1.5 rounded-xl border transition-all duration-200 active:scale-95 group focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#FF8C42] ${
    theme === 'dark'
      ? 'bg-black text-white border-white/20 hover:border-[#FF8C42] hover:bg-stone-900 shadow-sm'
      : 'bg-white text-stone-900 border-stone-300 hover:border-[#EA580C] hover:bg-orange-50/50 shadow-xs'
  } ${heightClasses} ${className}`;

  const content = (
    <>
      {/* Official Apple Icon */}
      <svg
        className="w-5 h-5 shrink-0 fill-current"
        viewBox="-0.5 -0.5 25 25"
        aria-hidden="true"
      >
        <path d="M12.152 6.896c-.948 0-2.415-1.078-3.96-1.04-2.04.027-3.91 1.183-4.961 3.014-2.117 3.675-.546 9.103 1.519 12.09 1.013 1.454 2.208 3.09 3.792 3.039 1.52-.065 2.09-.987 3.935-.987 1.831 0 2.35.987 3.96.948 1.637-.026 2.676-1.48 3.676-2.948 1.156-1.688 1.636-3.325 1.662-3.415-.039-.013-3.182-1.221-3.22-4.857-.026-3.04 2.48-4.494 2.597-4.559-1.429-2.09-3.623-2.324-4.39-2.376-2-.156-3.675 1.09-4.61 1.09zM15.53 3.83c.843-1.012 1.4-2.427 1.245-3.83-1.207.052-2.662.805-3.532 1.818-.78.896-1.454 2.338-1.273 3.714 1.338.104 2.715-.688 3.559-1.701z" />
      </svg>
      <div className="flex flex-col text-left leading-none">
        <span className="text-[9px] uppercase tracking-wider font-medium opacity-80">
          {comingSoon ? 'Coming soon on' : 'Download on the'}
        </span>
        <div className="flex items-center gap-1.5">
          <span className="text-[13px] font-bold tracking-tight">
            App Store
          </span>
          {comingSoon && (
            <span className="px-1.5 py-0.2 rounded-md bg-[#C2410C] text-white text-[9px] font-black uppercase tracking-wider">
              SOON
            </span>
          )}
        </div>
      </div>
    </>
  );

  if (comingSoon) {
    return (
      <button
        type="button"
        onClick={() => {
          toast.info('VigilAMC on the Apple App Store is launching soon.', {
            duration: 4000,
          });
        }}
        aria-label="VigilAMC on Apple App Store - Coming Soon"
        title="Apple App Store - Coming Soon"
        className={`${baseClasses} cursor-pointer`}
      >
        {content}
      </button>
    );
  }

  return (
    <a
      href={SITE_CONFIG.APP_STORE_URL}
      target="_blank"
      rel="noopener noreferrer"
      aria-label="Download VigilAMC on the App Store"
      className={baseClasses}
    >
      {content}
    </a>
  );
}

export default AppStoreBadge;
