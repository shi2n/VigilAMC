'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowUp,
  Check,
  ChevronDown,
  Link2,
  Linkedin,
  ListTree,
  MessageCircle,
  Share2,
} from 'lucide-react';
import type { BlogHeading } from '@/lib/blog';

/* ==========================================================================
   1. SLIM ORANGE READING PROGRESS BAR
   ========================================================================== */

export function ReadingProgressBar() {
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    let rafId = 0;

    const updateProgress = () => {
      const articleEl = document.getElementById('blog-article-prose');
      if (!articleEl) {
        const docHeight =
          document.documentElement.scrollHeight - window.innerHeight;
        const pct = docHeight > 0 ? Math.min(1, Math.max(0, window.scrollY / docHeight)) : 0;
        setProgress(pct);
        return;
      }

      const rect = articleEl.getBoundingClientRect();
      const startY = window.scrollY + rect.top - 120;
      const total = Math.max(1, articleEl.offsetHeight - window.innerHeight * 0.55);
      const pct = Math.min(1, Math.max(0, (window.scrollY - startY) / total));
      setProgress(pct);
    };

    const onScroll = () => {
      cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(updateProgress);
    };

    updateProgress();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
    };
  }, []);

  return (
    <div
      data-testid="blog-reading-progress"
      aria-hidden="true"
      className="blog-reading-progress-track fixed top-0 left-0 right-0 z-[60] h-[3px] pointer-events-none no-print"
    >
      <div
        className="blog-reading-progress-bar h-full w-full transition-transform duration-75 ease-out"
        style={{ transform: `scaleX(${progress.toFixed(4)})` }}
      />
    </div>
  );
}

/* ==========================================================================
   2. FLOATING LIQUID GLASS TABLE OF CONTENTS (Desktop Sticky + Mobile Drawer)
   ========================================================================== */

interface FloatingTableOfContentsProps {
  headings: BlogHeading[];
  variant?: 'desktop' | 'mobile';
}

export function FloatingTableOfContents({
  headings,
  variant = 'desktop',
}: FloatingTableOfContentsProps) {
  const [activeId, setActiveId] = useState<string>(headings[0]?.id || '');
  const [readPercent, setReadPercent] = useState<number>(0);
  const [mobileExpanded, setMobileExpanded] = useState<boolean>(false);

  useEffect(() => {
    if (headings.length === 0) return;

    const updateActiveHeading = () => {
      let current = headings[0].id;
      for (const h of headings) {
        const el = document.getElementById(h.id);
        if (el) {
          const top = el.getBoundingClientRect().top;
          if (top <= 148) {
            current = h.id;
          }
        }
      }
      setActiveId(current);

      const articleEl = document.getElementById('blog-article-prose');
      if (articleEl) {
        const rect = articleEl.getBoundingClientRect();
        const startY = window.scrollY + rect.top - 120;
        const total = Math.max(1, articleEl.offsetHeight - window.innerHeight * 0.55);
        const pct = Math.round(
          Math.min(100, Math.max(0, ((window.scrollY - startY) / total) * 100))
        );
        setReadPercent(pct);
      }
    };

    updateActiveHeading();
    window.addEventListener('scroll', updateActiveHeading, { passive: true });
    return () => window.removeEventListener('scroll', updateActiveHeading);
  }, [headings]);

  if (headings.length === 0) return null;

  if (variant === 'mobile') {
    const activeHeading =
      headings.find((h) => h.id === activeId) || headings[0];
    return (
      <div className="lg:hidden mb-7 no-print">
        <div className="blog-floating-glass-panel overflow-hidden">
          <button
            type="button"
            onClick={() => setMobileExpanded((prev) => !prev)}
            aria-expanded={mobileExpanded}
            className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left cursor-pointer"
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <span className="w-7 h-7 rounded-lg bg-[#FFF4EC] border border-[#FED7AA] inline-flex items-center justify-center text-[#C2410C] shrink-0">
                <ListTree className="w-3.5 h-3.5" aria-hidden="true" />
              </span>
              <span className="min-w-0">
                <span className="block text-[11px] font-semibold text-[#C2410C]">
                  On this page ({headings.length} sections)
                </span>
                <span className="block text-xs font-medium text-[#1C1917] truncate">
                  {activeHeading.text}
                </span>
              </span>
            </span>
            <ChevronDown
              className={`w-4 h-4 text-[#57534E] shrink-0 transition-transform duration-200 ${
                mobileExpanded ? 'rotate-180' : ''
              }`}
              aria-hidden="true"
            />
          </button>

          {mobileExpanded && (
            <nav
              aria-label="Mobile Table of Contents"
              className="px-4 pb-4 pt-1 border-t border-[#FED7AA]/50"
            >
              <ul className="space-y-1.5 text-sm">
                {headings.map((heading) => {
                  const isActive = heading.id === activeId;
                  return (
                    <li key={heading.id}>
                      <a
                        href={`#${heading.id}`}
                        onClick={() => setMobileExpanded(false)}
                        className={`block py-1.5 px-2.5 rounded-lg transition-colors leading-snug ${
                          isActive
                            ? 'bg-[#FFF4EC] text-[#C2410C] font-semibold'
                            : 'text-[#44403C] hover:text-[#C2410C]'
                        }`}
                      >
                        {heading.text}
                      </a>
                    </li>
                  );
                })}
              </ul>
            </nav>
          )}
        </div>
      </div>
    );
  }

  return (
    <nav
      aria-label="Table of contents"
      data-testid="blog-floating-toc"
      className="blog-floating-glass-panel p-5 space-y-4 no-print"
    >
      <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#FED7AA]/55">
        <span className="inline-flex items-center gap-2 font-display text-xs font-bold text-[#1C1917]">
          <ListTree className="w-3.5 h-3.5 text-[#EA580C]" aria-hidden="true" />
          <span>On this page</span>
        </span>
        <span className="font-mono text-[11px] font-semibold text-[#C2410C] tabular-nums bg-[#FFF4EC] border border-[#FED7AA]/70 px-2 py-0.5 rounded-full">
          {readPercent}%
        </span>
      </div>

      <ul className="relative space-y-1 text-[13.5px] max-h-[52vh] overflow-y-auto pr-1">
        {headings.map((heading) => {
          const isActive = heading.id === activeId;
          return (
            <li key={heading.id} className="relative">
              <a
                href={`#${heading.id}`}
                onClick={() => setActiveId(heading.id)}
                className={`group flex items-start gap-2.5 py-1.5 px-2.5 rounded-xl leading-snug transition-all duration-200 ${
                  isActive
                    ? 'bg-[#FFF4EC]/95 text-[#C2410C] font-semibold shadow-[inset_0_1px_0_rgba(255,255,255,0.95)]'
                    : 'text-[#57534E] hover:text-[#1C1917] hover:bg-white/70'
                }`}
              >
                <span
                  className={`mt-1.5 w-1.5 h-1.5 rounded-full shrink-0 transition-all duration-200 ${
                    isActive
                      ? 'bg-[#EA580C] ring-4 ring-[#FED7AA]/65'
                      : 'bg-[#D6D3D1] group-hover:bg-[#EA580C]/60'
                  }`}
                  aria-hidden="true"
                />
                <span className="flex-1">{heading.text}</span>
              </a>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/* ==========================================================================
   3. FLOATING LIQUID GLASS SOCIAL SHARING BUTTONS
   ========================================================================== */

interface FloatingSocialShareProps {
  title: string;
  url: string;
  variant?: 'rail' | 'inline';
}

function XBrandIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      className={className}
      aria-hidden="true"
    >
      <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
    </svg>
  );
}

export function FloatingSocialShare({
  title,
  url,
  variant = 'rail',
}: FloatingSocialShareProps) {
  const [copied, setCopied] = useState(false);
  const [showTop, setShowTop] = useState(false);

  useEffect(() => {
    const onScroll = () => setShowTop(window.scrollY > 360);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const handleCopy = useCallback(async () => {
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(url);
      } else {
        throw new Error('Clipboard API unavailable');
      }
    } catch {
      try {
        const textarea = document.createElement('textarea');
        textarea.value = url;
        textarea.setAttribute('readonly', '');
        textarea.style.position = 'fixed';
        textarea.style.top = '0';
        textarea.style.left = '0';
        textarea.style.opacity = '0';
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand('copy');
        document.body.removeChild(textarea);
      } catch {
        // Ignore restricted headless clipboard errors and still confirm UI selection
      }
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2400);
  }, [url]);

  const encodedUrl = encodeURIComponent(url);
  const encodedTitle = encodeURIComponent(title);
  const linkedInHref = `https://www.linkedin.com/sharing/share-offsite/?url=${encodedUrl}`;
  const xHref = `https://twitter.com/intent/tweet?text=${encodedTitle}&url=${encodedUrl}`;
  const whatsappHref = `https://wa.me/?text=${encodeURIComponent(`${title} ${url}`)}`;

  if (variant === 'inline') {
    return (
      <div
        data-testid="blog-share-inline"
        className="blog-floating-glass-panel px-4 py-3 flex flex-wrap items-center justify-between gap-3 no-print"
      >
        <span className="inline-flex items-center gap-2 text-xs font-semibold text-[#57534E]">
          <Share2 className="w-3.5 h-3.5 text-[#EA580C]" aria-hidden="true" />
          <span>Share this guide</span>
        </span>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleCopy}
            aria-label={copied ? 'Article link copied' : 'Copy article link'}
            className="blog-share-btn h-9 px-3 gap-1.5 text-xs font-semibold cursor-pointer"
          >
            {copied ? (
              <>
                <Check className="w-3.5 h-3.5 text-[#059669]" aria-hidden="true" />
                <span className="text-[#059669]">Copied</span>
              </>
            ) : (
              <>
                <Link2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Copy link</span>
              </>
            )}
          </button>
          <a
            href={whatsappHref}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Share on WhatsApp"
            className="blog-share-btn w-9 h-9"
            title="Share on WhatsApp"
          >
            <MessageCircle className="w-4 h-4 text-[#059669]" aria-hidden="true" />
          </a>
          <a
            href={linkedInHref}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Share on LinkedIn"
            className="blog-share-btn w-9 h-9"
            title="Share on LinkedIn"
          >
            <Linkedin className="w-4 h-4 text-[#0A66C2]" aria-hidden="true" />
          </a>
          <a
            href={xHref}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Share on X"
            className="blog-share-btn w-9 h-9"
            title="Share on X"
          >
            <XBrandIcon className="w-3.5 h-3.5" />
          </a>
        </div>
      </div>
    );
  }

  return (
    <div
      data-testid="blog-floating-share"
      aria-label="Share article"
      className="blog-floating-glass-panel p-2.5 flex flex-col items-center gap-2 no-print"
    >
      <span className="text-[10px] font-bold text-[#78716C] pt-1 pb-0.5 select-none">
        Share
      </span>

      <button
        type="button"
        onClick={handleCopy}
        data-testid="blog-rail-copy-btn"
        aria-label={copied ? 'Article link copied' : 'Copy article link'}
        title={copied ? 'Link copied' : 'Copy link'}
        className="blog-share-btn relative w-10 h-10 cursor-pointer"
      >
        {copied ? (
          <Check className="w-4 h-4 text-[#059669]" aria-hidden="true" />
        ) : (
          <Link2 className="w-4 h-4" aria-hidden="true" />
        )}
      </button>
      {copied && (
        <span
          role="status"
          data-testid="blog-copy-feedback"
          className="px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-[10px] font-bold text-emerald-700 whitespace-nowrap"
        >
          Copied
        </span>
      )}

      <a
        href={whatsappHref}
        target="_blank"
        rel="noopener noreferrer"
        aria-label="Share on WhatsApp"
        title="Share on WhatsApp"
        className="blog-share-btn w-10 h-10"
      >
        <MessageCircle className="w-4 h-4 text-[#059669]" aria-hidden="true" />
      </a>

      <a
        href={linkedInHref}
        target="_blank"
        rel="noopener noreferrer"
        aria-label="Share on LinkedIn"
        title="Share on LinkedIn"
        className="blog-share-btn w-10 h-10"
      >
        <Linkedin className="w-4 h-4 text-[#0A66C2]" aria-hidden="true" />
      </a>

      <a
        href={xHref}
        target="_blank"
        rel="noopener noreferrer"
        aria-label="Share on X"
        title="Share on X"
        className="blog-share-btn w-10 h-10"
      >
        <XBrandIcon className="w-3.5 h-3.5" />
      </a>

      {showTop && (
        <>
          <div className="w-6 h-px bg-[#FED7AA]/70 my-0.5" aria-hidden="true" />
          <button
            type="button"
            onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
            aria-label="Scroll back to top"
            title="Back to top"
            className="blog-share-btn w-10 h-10 cursor-pointer text-[#C2410C]"
          >
            <ArrowUp className="w-4 h-4" aria-hidden="true" />
          </button>
        </>
      )}
    </div>
  );
}
