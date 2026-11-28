import React from 'react';
import Link from 'next/link';
import { headers } from 'next/headers';
import { ArrowLeft, FileSearch } from 'lucide-react';

export default function BlogNotFound() {
  const requestHeaders = headers();
  const isBlogSubdomain = requestHeaders.get('x-blog-subdomain') === '1';
  const blogHomeHref = isBlogSubdomain ? '/' : '/blog';

  return (
    <section className="py-20 sm:py-28 bg-white">
      <div className="max-w-xl mx-auto px-4 text-center space-y-5">
        <div className="w-14 h-14 mx-auto rounded-2xl bg-[#FFF4EC] border border-[#FED7AA] flex items-center justify-center text-[#EA580C]">
          <FileSearch className="w-7 h-7" aria-hidden="true" />
        </div>
        <h1 className="font-display text-3xl font-bold text-[#1C1917]">
          Article not found
        </h1>
        <p className="text-sm sm:text-base text-[#44403C] leading-relaxed">
          This blog post may have moved or the URL has a typo. Browse all published fire-safety AMC guides on the blog home page.
        </p>
        <div className="pt-2">
          <Link
            href={blogHomeHref}
            className="btn-flame inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-bold text-white"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            <span>Back to VigilAMC Blog</span>
          </Link>
        </div>
      </div>
    </section>
  );
}
