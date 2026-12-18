import React from 'react';
import { headers } from 'next/headers';
import { ArrowUpRight, Calculator, Flame } from 'lucide-react';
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
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }}
      />

      {/* Hero Header */}
      <section
        className="relative overflow-hidden border-b border-[#FED7AA]/60 py-14 sm:py-20"
        style={{ background: 'linear-gradient(180deg, #FFFFFF 0%, #FFF8F2 100%)' }}
      >
        <div
          className="pointer-events-none absolute top-[20%] left-1/2 -translate-x-1/2 w-[680px] h-[300px] rounded-full"
          style={{
            background:
              'radial-gradient(ellipse at center, rgba(234, 88, 12, 0.09) 0%, rgba(255, 140, 66, 0.04) 48%, rgba(255, 255, 255, 0) 74%)',
          }}
          aria-hidden="true"
        />
        <div className="relative z-10 max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="max-w-3xl space-y-4">
            <span className="lg-pill inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-bold uppercase tracking-wider text-[#C2410C]">
              <Flame className="w-3.5 h-3.5 text-[#EA580C]" aria-hidden="true" />
              Fire Safety AMC Field Notes
            </span>

            <h1 className="font-sans text-3xl sm:text-5xl font-bold tracking-[-0.03em] text-[#1C1917] leading-[1.1]">
              Practical guides for fire-safety agencies and facility teams
            </h1>

            <p className="text-base sm:text-lg text-[#44403C] leading-relaxed max-w-2xl">
              Checklists, Indian statutory rules, and field workflows for IS 2190 servicing, Form B renewals, and verifiable site inspections.
            </p>
          </div>
        </div>
      </section>

      {/* Posts + Filter */}
      <section className="py-12 sm:py-16 bg-white">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
          <BlogIndexClient
            posts={postSummaries}
            categories={categories}
            basePath={basePath}
          />
        </div>
      </section>

      {/* Bottom Product CTA */}
      <section className="pb-16 sm:pb-20 bg-white">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="lg-card-warm relative overflow-hidden rounded-3xl p-7 sm:p-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
            <div className="relative z-10 max-w-xl space-y-2">
              <h2 className="font-sans text-2xl sm:text-3xl font-bold text-[#1C1917] tracking-[-0.02em]">
                Run every AMC inspection on one platform
              </h2>
              <p className="text-sm sm:text-base text-[#44403C] leading-relaxed">
                Track extinguishers, hydrants, and pump rooms with Asset Tag IDs, live camera photos, GPS timestamps, and one-click Form B compliance reports.
              </p>
            </div>

            <div className="relative z-10 flex flex-wrap items-center gap-3 shrink-0">
              <a
                href={`${SITE_CONFIG.SITE_URL}/tools/extinguisher-calculator`}
                className="btn-liquid-secondary min-h-[46px] inline-flex items-center gap-2 px-5 py-2.5 rounded-[15px] text-sm font-bold"
              >
                <Calculator className="w-4 h-4" aria-hidden="true" />
                <span>Free Audit Calculator</span>
              </a>
              <a
                href={`${SITE_CONFIG.SITE_URL}/contact`}
                className="btn-flame min-h-[46px] inline-flex items-center gap-2 px-5 py-2.5 rounded-[15px] text-sm font-bold text-white"
              >
                <span>Book a Free Demo</span>
                <ArrowUpRight className="w-4 h-4" aria-hidden="true" />
              </a>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
