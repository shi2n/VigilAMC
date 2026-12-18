import React from 'react';
import Link from 'next/link';
import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Calendar,
  Clock,
  ShieldCheck,
} from 'lucide-react';
import { getPostBySlug, getRelatedPosts } from '@/lib/blog';
import { formatDisplay } from '@/lib/dates';
import { SITE_CONFIG } from '@/lib/siteConfig';
import { MarkdownRenderer } from '@/components/blog/MarkdownRenderer';
import { BlogEditorialCover } from '@/components/blog/BlogEditorialCover';
import { BlogArticleCard } from '@/components/blog/BlogArticleCard';
import {
  FloatingSocialShare,
  FloatingTableOfContents,
  ReadingProgressBar,
} from '@/components/blog/ArticleReadingExperience';
import { BlogNewsletterForm } from '@/components/blog/BlogNewsletterForm';

interface BlogArticlePageProps {
  params: {
    slug: string;
  };
}

export function generateMetadata({ params }: BlogArticlePageProps): Metadata {
  const post = getPostBySlug(params.slug);
  if (!post) {
    return {
      title: 'Article Not Found',
      robots: { index: false, follow: false },
    };
  }

  const canonicalUrl = `${SITE_CONFIG.BLOG_URL}/${post.slug}`;
  const seoTitle = post.metaTitle || post.title;
  const rawOgImage = post.ogImage || post.coverImage;
  const absoluteOgImage = rawOgImage
    ? rawOgImage.startsWith('http')
      ? rawOgImage
      : `${SITE_CONFIG.SITE_URL}${rawOgImage}`
    : undefined;

  return {
    title: seoTitle,
    description: post.excerpt,
    keywords: post.tags,
    authors: [{ name: post.author, url: SITE_CONFIG.SITE_URL }],
    alternates: {
      canonical: canonicalUrl,
    },
    openGraph: {
      title: seoTitle,
      description: post.excerpt,
      url: canonicalUrl,
      siteName: 'VigilAMC Blog',
      locale: 'en_IN',
      type: 'article',
      publishedTime: post.publishedAt,
      modifiedTime: post.updatedAt || post.publishedAt,
      authors: [post.author],
      tags: post.tags,
      ...(absoluteOgImage
        ? {
            images: [
              {
                url: absoluteOgImage,
                width: 1200,
                height: 675,
                alt: post.coverImageAlt || post.title,
              },
            ],
          }
        : {}),
    },
    twitter: {
      card: 'summary_large_image',
      title: seoTitle,
      description: post.excerpt,
      creator: '@vigilamc',
      ...(absoluteOgImage ? { images: [absoluteOgImage] } : {}),
    },
  };
}

export default function BlogArticlePage({ params }: BlogArticlePageProps) {
  const post = getPostBySlug(params.slug);
  if (!post) {
    notFound();
  }

  const requestHeaders = headers();
  const isBlogSubdomain = requestHeaders.get('x-blog-subdomain') === '1';
  const blogHomeHref = isBlogSubdomain ? '/' : '/blog';
  const articleHref = (slug: string) =>
    isBlogSubdomain ? `/${slug}` : `/blog/${slug}`;

  const relatedPosts = getRelatedPosts(post.slug, post.category, 3);
  const tocHeadings = post.headings.filter((h) => h.level === 2);

  const rawCoverImage = post.ogImage || post.coverImage;
  const absoluteCoverImage = rawCoverImage
    ? rawCoverImage.startsWith('http')
      ? rawCoverImage
      : `${SITE_CONFIG.SITE_URL}${rawCoverImage}`
    : undefined;

  const canonicalUrl = `${SITE_CONFIG.BLOG_URL}/${post.slug}`;
  const wordCount = post.content
    .replace(/[#*`>|_-]/g, ' ')
    .split(/\s+/)
    .filter(Boolean).length;

  const publisherEntity = {
    '@type': 'Organization',
    '@id': `${SITE_CONFIG.SITE_URL}/#organization`,
    name: SITE_CONFIG.COMPANY_NAME,
    legalName: SITE_CONFIG.LEGAL_NAME,
    url: SITE_CONFIG.SITE_URL,
    logo: {
      '@type': 'ImageObject',
      url: `${SITE_CONFIG.SITE_URL}/brand/logo-tile-512.png`,
      width: 512,
      height: 512,
    },
    sameAs: [
      SITE_CONFIG.SOCIAL.LINKEDIN,
      SITE_CONFIG.SOCIAL.INSTAGRAM,
      SITE_CONFIG.SOCIAL.TWITTER,
      SITE_CONFIG.SOCIAL.YOUTUBE,
    ],
  };

  const articleSchema = {
    '@type': 'BlogPosting',
    '@id': `${canonicalUrl}#article`,
    headline: post.title,
    ...(post.metaTitle ? { alternativeHeadline: post.metaTitle } : {}),
    description: post.excerpt,
    inLanguage: 'en-IN',
    articleSection: post.category,
    wordCount,
    url: canonicalUrl,
    ...(absoluteCoverImage
      ? {
          image: {
            '@type': 'ImageObject',
            url: absoluteCoverImage,
            width: 1600,
            height: 900,
            caption: post.coverImageAlt || post.title,
          },
        }
      : {}),
    datePublished: post.publishedAt,
    dateModified: post.updatedAt || post.publishedAt,
    mainEntityOfPage: {
      '@type': 'WebPage',
      '@id': canonicalUrl,
    },
    author: {
      '@type': 'Person',
      name: post.author,
      jobTitle: post.authorRole,
      url: `${SITE_CONFIG.SITE_URL}/founder`,
      worksFor: {
        '@type': 'Organization',
        name: SITE_CONFIG.COMPANY_NAME,
        url: SITE_CONFIG.SITE_URL,
      },
    },
    publisher: publisherEntity,
    about: {
      '@type': 'SoftwareApplication',
      name: 'VigilAMC',
      applicationCategory: 'BusinessApplication',
      operatingSystem: 'Web, Android',
      url: SITE_CONFIG.SITE_URL,
      description:
        'Offline-first fire safety Annual Maintenance Contract (AMC) and compliance software for Indian fire-safety agencies and commercial buildings.',
    },
    keywords: post.tags.join(', '),
  };

  const breadcrumbSchema = {
    '@type': 'BreadcrumbList',
    itemListElement: [
      {
        '@type': 'ListItem',
        position: 1,
        name: 'VigilAMC',
        item: SITE_CONFIG.SITE_URL,
      },
      {
        '@type': 'ListItem',
        position: 2,
        name: 'Blog',
        item: SITE_CONFIG.BLOG_URL,
      },
      {
        '@type': 'ListItem',
        position: 3,
        name: post.title,
        item: canonicalUrl,
      },
    ],
  };

  const graphNodes: Record<string, unknown>[] = [articleSchema, breadcrumbSchema];
  if (post.faqs.length > 0) {
    graphNodes.push({
      '@type': 'FAQPage',
      mainEntity: post.faqs.map((faq) => ({
        '@type': 'Question',
        name: faq.question,
        acceptedAnswer: {
          '@type': 'Answer',
          text: faq.answer,
        },
      })),
    });
  }

  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': graphNodes,
  };

  const authorInitial = (post.author || 'S').trim().charAt(0).toUpperCase();

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c'),
        }}
      />

      {/* Slim Orange Reading Progress Bar */}
      <ReadingProgressBar />

      {/* ====================================================================
          EDITORIAL ARTICLE MASTHEAD
          ==================================================================== */}
      <header className="blog-hero-mesh relative border-b border-[#FED7AA]/45 pt-8 sm:pt-12 pb-16 sm:pb-24">
        <div
          aria-hidden="true"
          className="blog-hero-grid-pattern pointer-events-none absolute inset-0"
        />
        <div
          aria-hidden="true"
          className="blog-mesh-orb-a pointer-events-none absolute -top-16 left-[12%] w-[340px] h-[220px] rounded-full"
        />
        <div
          aria-hidden="true"
          className="blog-mesh-orb-b pointer-events-none absolute top-8 right-[10%] w-[360px] h-[240px] rounded-full"
        />

        <div className="relative z-10 max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 space-y-6">
          {/* Top Breadcrumb + Back Link */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Link
              href={blogHomeHref}
              className="lg-pill inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold text-[#C2410C] hover:border-[#EA580C]/60 transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              <span>All VigilAMC Insights</span>
            </Link>

            <div className="flex flex-wrap items-center gap-2.5 text-xs font-medium text-[#57534E]">
              <span className="blog-frosted-badge inline-flex items-center px-3 py-1 rounded-full font-semibold text-[#9A3412]">
                {post.category}
              </span>
              <span className="inline-flex items-center gap-1.5 tabular-nums">
                <Calendar className="w-3.5 h-3.5 text-[#EA580C]" aria-hidden="true" />
                <span>{formatDisplay(post.publishedAt)}</span>
              </span>
              <span className="w-1 h-1 rounded-full bg-[#D6D3D1]" aria-hidden="true" />
              <span className="inline-flex items-center gap-1.5 tabular-nums">
                <Clock className="w-3.5 h-3.5 text-[#EA580C]" aria-hidden="true" />
                <span>{post.readingTime}</span>
              </span>
            </div>
          </div>

          {/* Large Editorial Heading + Lead Deck */}
          <div className="space-y-4">
            <h1 className="font-display text-3xl sm:text-4xl lg:text-[45px] font-bold tracking-[-0.028em] text-[#1C1917] leading-[1.18] text-balance">
              {post.title}
            </h1>

            <p className="text-base sm:text-[19px] text-[#44403C] leading-[1.65] max-w-3xl text-pretty">
              {post.excerpt}
            </p>
          </div>

          {/* Author & Updated Date Metadata Bar */}
          <div className="pt-2 flex flex-wrap items-center justify-between gap-4">
            <a
              href={`${SITE_CONFIG.SITE_URL}/founder`}
              className="inline-flex items-center gap-3 group rounded-xl"
            >
              <span className="w-10 h-10 rounded-full bg-gradient-to-br from-[#FFF4EC] to-[#FFEDD5] border border-[#FED7AA] inline-flex items-center justify-center font-display text-sm font-bold text-[#C2410C] shadow-[inset_0_1px_0_rgba(255,255,255,0.96)]">
                {authorInitial}
              </span>
              <span className="text-sm">
                <span className="block font-semibold text-[#1C1917] group-hover:text-[#C2410C] transition-colors">
                  {post.author}
                </span>
                <span className="block text-xs text-[#57534E]">
                  {post.authorRole}
                </span>
              </span>
            </a>

            {post.updatedAt && post.updatedAt !== post.publishedAt && (
              <span className="text-xs font-medium text-[#57534E] bg-white/75 border border-[#FED7AA]/70 px-3 py-1 rounded-full tabular-nums">
                Updated {formatDisplay(post.updatedAt)}
              </span>
            )}
          </div>
        </div>
      </header>

      {/* ====================================================================
          PREMIUM FULL-WIDTH FEATURED COVER FRAME
          ==================================================================== */}
      <div className="relative z-20 max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 -mt-10 sm:-mt-16">
        <figure className="group rounded-[24px] p-2 sm:p-3 bg-white/85 backdrop-blur-xl border border-[#FED7AA]/85 shadow-[inset_0_1.5px_0_rgba(255,255,255,1),0_28px_64px_-26px_rgba(28,25,23,0.20),0_10px_28px_-18px_rgba(194,65,12,0.16)]">
          <div className="aspect-[16/9] w-full overflow-hidden rounded-[18px] bg-[#FFF8F2]">
            <BlogEditorialCover
              slug={post.slug}
              title={post.title}
              category={post.category}
              fallbackSrc={post.coverImage}
              alt={post.coverImageAlt || post.title}
              priority
              variant="hero"
            />
          </div>
        </figure>
      </div>

      {/* ====================================================================
          3-ZONE EDITORIAL READING LAYOUT
          Left: Floating Social Share Dock (xl+)
          Center: 760px Max-Width Editorial Prose + Tags + Newsletter
          Right: Floating Glass Table of Contents + Walkthrough Card (lg+)
          ==================================================================== */}
      <section className="py-12 sm:py-16">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-1 lg:grid-cols-12 gap-10 xl:gap-11 items-start">
          {/* Desktop Floating Glass Social Share Rail */}
          <div className="hidden xl:flex xl:col-span-1 xl:sticky xl:top-28 justify-center">
            <FloatingSocialShare title={post.title} url={canonicalUrl} variant="rail" />
          </div>

          {/* Center Reading Column (strictly capped at 760px prose width) */}
          <article
            id="blog-article-prose"
            className="lg:col-span-8 xl:col-span-7 w-full max-w-[760px] mx-auto space-y-9"
          >
            {/* Mobile & Tablet Collapsible Glass TOC */}
            <FloatingTableOfContents headings={tocHeadings} variant="mobile" />

            {/* Editorial Markdown Content */}
            <MarkdownRenderer blocks={post.blocks} />

            {/* Topic Tags */}
            {post.tags.length > 0 && (
              <div className="pt-6 border-t border-[#FED7AA]/60 flex flex-wrap items-center gap-2">
                {post.tags.map((tag) => (
                  <span
                    key={tag}
                    className="lg-pill px-3 py-1 rounded-full text-xs font-semibold text-[#57534E]"
                  >
                    {tag}
                  </span>
                ))}
              </div>
            )}

            {/* Inline Glass Share Bar (always handy at article end & on mobile/tablet) */}
            <FloatingSocialShare
              title={post.title}
              url={canonicalUrl}
              variant="inline"
            />

            {/* Elegant Post-Article Liquid Glass Newsletter Dispatch */}
            <div className="blog-bento-card p-6 sm:p-8 space-y-4 no-print">
              <div className="space-y-1.5">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#C2410C]">
                  <ShieldCheck className="w-4 h-4 text-[#EA580C]" aria-hidden="true" />
                  <span>VigilAMC Compliance Dispatch</span>
                </span>
                <h2 className="font-display text-xl sm:text-2xl font-bold text-[#1C1917] tracking-tight">
                  Get new Indian fire-safety checklists in your inbox
                </h2>
                <p className="text-sm text-[#44403C] leading-relaxed">
                  Practical guides on BIS maintenance standards, state Fire NOC renewals, and AMC field workflows. Sent once a month.
                </p>
              </div>
              <BlogNewsletterForm source="blog-article" />
            </div>
          </article>

          {/* Desktop Floating Glass Table of Contents + Platform Walkthrough */}
          <aside className="lg:col-span-4 lg:sticky lg:top-24 space-y-6">
            <FloatingTableOfContents headings={tocHeadings} variant="desktop" />

            <div className="blog-floating-glass-panel p-6 space-y-4 no-print">
              <span className="lg-pill inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11.5px] font-semibold text-[#C2410C]">
                VigilAMC Platform
              </span>
              <h2 className="font-display text-xl font-bold text-[#1C1917] leading-snug tracking-tight">
                Digitize your fire AMC registers
              </h2>
              <p className="text-sm text-[#44403C] leading-relaxed">
                Run offline basement checklists, capture GPS-stamped photos, and prepare A4 Form B inspection reports with a GST repair quote on your letterhead.
              </p>
              <div className="flex flex-col gap-2.5 pt-1">
                <a
                  href={`${SITE_CONFIG.SITE_URL}/contact`}
                  className="btn-flame min-h-[46px] w-full rounded-[15px] text-white text-sm font-bold inline-flex items-center justify-center gap-1.5"
                >
                  <span>Book a 15-min walkthrough</span>
                  <ArrowUpRight className="w-4 h-4" aria-hidden="true" />
                </a>
                <a
                  href={`${SITE_CONFIG.SITE_URL}/sample-report`}
                  className="btn-liquid-secondary min-h-[44px] w-full rounded-[15px] text-sm font-semibold inline-flex items-center justify-center"
                >
                  Open the sample report
                </a>
              </div>
            </div>
          </aside>
        </div>
      </section>

      {/* ====================================================================
          RELATED ARTICLES — 3-COLUMN LIQUID GLASS CARDS
          ==================================================================== */}
      {relatedPosts.length > 0 && (
        <section className="py-14 sm:py-20 bg-gradient-to-b from-[#FFF8F2]/65 to-[#FFFDFB] border-t border-[#FED7AA]/55 no-print">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-7">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-1">
                <span className="text-xs font-semibold text-[#C2410C]">
                  Continue reading
                </span>
                <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#1C1917] tracking-tight">
                  Related fire-safety guides
                </h2>
              </div>
              <Link
                href={blogHomeHref}
                className="btn-liquid-secondary inline-flex items-center gap-1.5 px-4 py-2 rounded-[14px] text-sm font-bold"
              >
                <span>View all insights</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </Link>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 lg:gap-7">
              {relatedPosts.map((related) => (
                <BlogArticleCard
                  key={related.slug}
                  post={related}
                  href={articleHref(related.slug)}
                />
              ))}
            </div>
          </div>
        </section>
      )}
    </>
  );
}
