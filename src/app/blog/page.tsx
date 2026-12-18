import React from 'react';
import { headers } from 'next/headers';
import { ArrowUpRight, Calculator, ShieldCheck } from 'lucide-react';
import { getAllCategories, getAllPosts } from '@/lib/blog';
import { SITE_CONFIG } from '@/lib/siteConfig';
import { BlogIndexClient } from '@/components/blog/BlogIndexClient';

export default function BlogIndexPage() {
  const requestHeaders = headers();
  const isBlogSubdomain = requestHeaders.get('x-blog-subdomain') === '1';
  const basePath = isBlogSubdomain ? '' : '/blog';

  const posts = getAllPosts();
  const categories = getAllCategories();

  const postSummaries = posts.map(
    ({
      slug,
      title,
      excerpt,
      coverImage,
      coverImageAlt,
      publishedAt,
      updatedAt,
      author,
      authorRole,
      category,
      tags,
      readingTime,
      featured,
    }) => ({
      slug,
      title,
      excerpt,
      coverImage,
      coverImageAlt,
      publishedAt,
      updatedAt,
      author,
      authorRole,
      category,
      tags,
      readingTime,
      featured,
    })
  );

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Blog',
    name: 'VigilAMC Blog',
    url: SITE_CONFIG.BLOG_URL,
    description:
      'Field guides on IS 2190 maintenance, Form B compliance, and fire-safety AMC operations across India.',
    publisher: {
      '@type': 'Organization',
      name: SITE_CONFIG.COMPANY_NAME,
      url: SITE_CONFIG.SITE_URL,
      logo: {
        '@type': 'ImageObject',
        url: `${SITE_CONFIG.SITE_URL}/brand/logo-tile-512.png`,
      },
    },
    blogPost: posts.map((post) => ({
      '@type': 'BlogPosting',
      headline: post.title,
      description: post.excerpt,
      datePublished: post.publishedAt,
      dateModified: post.updatedAt || post.publishedAt,
      url: `${SITE_CONFIG.BLOG_URL}/${post.slug}`,
      author: {
        '@type': 'Person',
        name: post.author,
      },
    })),
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c'),
        }}
      />

      {/* Interactive Editorial Experience: Hero + Bento + Sticky Categories + 3-Col Grid */}
      <BlogIndexClient
        posts={postSummaries}
        categories={categories}
        basePath={basePath}
      />

      {/* Bottom Product Platform Banner */}
      <section className="pb-16 sm:pb-24">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="blog-bento-card relative overflow-hidden p-7 sm:p-10 lg:p-12 flex flex-col lg:flex-row lg:items-center justify-between gap-7">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -right-24 -top-24 w-80 h-80 rounded-full"
              style={{
                background:
                  'radial-gradient(circle, rgba(234, 88, 12, 0.16) 0%, rgba(254, 215, 170, 0.08) 52%, transparent 72%)',
              }}
            />

            <div className="relative z-10 max-w-2xl space-y-3">
              <span className="lg-pill inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold text-[#C2410C]">
                <ShieldCheck className="w-3.5 h-3.5 text-[#EA580C]" aria-hidden="true" />
                <span>VigilAMC Field &amp; Compliance Platform</span>
              </span>
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#1C1917] tracking-[-0.025em]">
                Run every fire AMC inspection on one offline-ready platform
              </h2>
              <p className="text-sm sm:text-base text-[#44403C] leading-relaxed">
                Track extinguishers, hydrants, and pump rooms by Asset Tag ID with basement offline sync, live GPS camera proof, and A4 Form B inspection reports.
              </p>
            </div>

            <div className="relative z-10 flex flex-wrap items-center gap-3 shrink-0">
              <a
                href={`${SITE_CONFIG.SITE_URL}/tools/extinguisher-calculator`}
                className="btn-liquid-secondary min-h-[48px] inline-flex items-center gap-2 px-5 py-2.5 rounded-[15px] text-sm font-bold"
              >
                <Calculator className="w-4 h-4" aria-hidden="true" />
                <span>Free Audit Calculator</span>
              </a>
              <a
                href={`${SITE_CONFIG.SITE_URL}/contact`}
                className="btn-flame min-h-[48px] inline-flex items-center gap-2 px-6 py-2.5 rounded-[15px] text-sm font-bold text-white"
              >
                <span>Book a 15-min walkthrough</span>
                <ArrowUpRight className="w-4 h-4" aria-hidden="true" />
              </a>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
