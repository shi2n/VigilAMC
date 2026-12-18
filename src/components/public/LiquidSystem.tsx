import React from 'react';
import Link from 'next/link';

/**
 * Shared Liquid Glass Public Design System primitives.
 * Single source of truth derived from the redesigned VigilAMC homepage.
 * Styled by the `.public-liquid-glass` token rules in `src/app/globals.css`.
 */

export function LiquidPill({
  children,
  className = '',
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <span
      className={`lg-pill inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full text-xs sm:text-[13px] font-semibold text-[#C2410C] ${className}`}
    >
      {children}
    </span>
  );
}

export function LiquidIconWell({
  children,
  size = 'md',
  className = '',
}: {
  children: React.ReactNode;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}) {
  const sizeClass =
    size === 'sm'
      ? 'w-9 h-9 rounded-xl'
      : size === 'lg'
      ? 'w-12 h-12 rounded-2xl'
      : 'w-10 h-10 rounded-xl';
  return (
    <span
      className={`lg-icon-well inline-flex items-center justify-center shrink-0 ${sizeClass} ${className}`}
    >
      {children}
    </span>
  );
}

export function LiquidCard({
  children,
  variant = 'white',
  interactive = false,
  className = '',
}: {
  children: React.ReactNode;
  variant?: 'white' | 'warm';
  interactive?: boolean;
  className?: string;
}) {
  const surface = variant === 'warm' ? 'lg-card-warm' : 'lg-card';
  return (
    <div
      className={`${surface} ${
        interactive ? 'lg-card-interactive' : ''
      } rounded-3xl ${className}`}
    >
      {children}
    </div>
  );
}

export function LiquidImageFrame({
  children,
  className = '',
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={`lg-image-frame rounded-2xl overflow-hidden ${className}`}>
      {children}
    </div>
  );
}

export function PublicHero({
  eyebrow,
  title,
  subtitle,
  actions,
  children,
  align = 'center',
  compact = false,
  ariaLabel,
}: {
  eyebrow?: React.ReactNode;
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  actions?: React.ReactNode;
  children?: React.ReactNode;
  align?: 'center' | 'left';
  compact?: boolean;
  ariaLabel?: string;
}) {
  const isCentered = align === 'center';
  return (
    <section
      aria-label={ariaLabel}
      className={`relative overflow-hidden border-b border-[#FED7AA]/60 ${
        compact
          ? 'pt-10 pb-12 sm:pt-14 sm:pb-16'
          : 'pt-10 pb-14 sm:pt-14 sm:pb-20'
      }`}
      style={{
        background: 'linear-gradient(180deg, #FFFFFF 0%, #FFF8F2 100%)',
      }}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute top-[22%] left-1/2 -translate-x-1/2 w-[780px] h-[340px] rounded-full"
        style={{
          background:
            'radial-gradient(ellipse at center, rgba(234, 88, 12, 0.09) 0%, rgba(255, 140, 66, 0.04) 48%, rgba(255, 255, 255, 0) 74%)',
        }}
      />

      <div className="relative z-10 max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-8">
        <div
          className={
            isCentered ? 'text-center max-w-[900px] mx-auto' : 'max-w-[820px]'
          }
        >
          {eyebrow && <div className="mb-4 sm:mb-5">{eyebrow}</div>}

          <h1 className="font-sans font-bold tracking-[-0.035em] text-[#1C1917] text-[34px] sm:text-[48px] lg:text-[58px] leading-[1.07] text-balance">
            {title}
          </h1>

          {subtitle && (
            <p
              className={`mt-4 sm:mt-5 text-[16px] sm:text-[18px] text-[#44403C] leading-[1.58] text-pretty ${
                isCentered ? 'max-w-[660px] mx-auto' : 'max-w-[640px]'
              }`}
            >
              {subtitle}
            </p>
          )}

          {actions && (
            <div
              className={`mt-7 flex flex-col sm:flex-row flex-wrap items-center gap-3.5 ${
                isCentered ? 'justify-center' : 'justify-start'
              }`}
            >
              {actions}
            </div>
          )}
        </div>

        {children}
      </div>
    </section>
  );
}

export function LiquidButtonLink({
  href,
  variant = 'primary',
  children,
  className = '',
  external = false,
  ...rest
}: {
  href: string;
  variant?: 'primary' | 'secondary' | 'on-orange' | 'ghost-on-orange';
  children: React.ReactNode;
  className?: string;
  external?: boolean;
} & Omit<React.AnchorHTMLAttributes<HTMLAnchorElement>, 'href'>) {
  const base =
    'min-h-[48px] inline-flex items-center justify-center gap-2 px-6 py-3 rounded-[15px] font-semibold text-[15px] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#EA580C]';
  const variantClass =
    variant === 'primary'
      ? 'btn-flame text-white'
      : variant === 'secondary'
      ? 'btn-liquid-secondary text-[#C2410C]'
      : variant === 'on-orange'
      ? 'btn-liquid-on-orange font-bold text-[#9A3412]'
      : 'btn-liquid-ghost-on-orange text-white';

  const combined = `${variantClass} ${base} ${className}`.trim();

  if (external || href.startsWith('http') || href.startsWith('mailto:') || href.startsWith('tel:')) {
    return (
      <a href={href} className={combined} {...rest}>
        {children}
      </a>
    );
  }

  return (
    <Link href={href} className={combined} {...rest}>
      {children}
    </Link>
  );
}
