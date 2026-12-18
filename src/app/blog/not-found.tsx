import React from 'react';
import Link from 'next/link';
import { headers } from 'next/headers';
import { ArrowLeft, FileSearch } from 'lucide-react';

export default function BlogNotFound() {
  const requestHeaders = headers();
  const isBlogSubdomain = requestHeaders.get('x-blog-subdomain') === '1';
  const blogHomeHref = isBlogSubdomain ? '/' : '/blog';

  return (
    <section className="blog-hero-mesh py-20 sm:py-28">
      <div className="max-w-lg mx-auto px-4">
        <div className="blog-floating-glass-panel p-8 sm:p-10 text-center space-y-5">
          <div className="lg-icon-well w-14 h-14 mx-auto rounded-2xl flex items-center justify-center text-[#EA580C]">
            <FileSearch className="w-7 h-7" aria-hidden="true" />
          </div>
          <h1 className="font-display text-3xl font-bold text-[#1C1917] tracking-tight">
            Article not found
          </h1>
          <p className="text-sm sm:text-base text-[#44403C] leading-relaxed">
            This guide may have moved or the link has a typo. Browse all published fire-safety AMC guides on VigilAMC Insights.
          </p>
          <div className="pt-2">
            <Link
              href={blogHomeHref}
              className="btn-flame inline-flex items-center gap-2 px-6 py-3 rounded-[15px] text-sm font-bold text-white"
            >
              <ArrowLeft className="w-4 h-4" aria-hidden="true" />
              <span>Back to VigilAMC Insights</span>
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
