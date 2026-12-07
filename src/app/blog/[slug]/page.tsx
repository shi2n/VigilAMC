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
  Tag,
  User,
} from 'lucide-react';
import { getPostBySlug, getRelatedPosts } from '@/lib/blog';
import { formatDisplay } from '@/lib/dates';
import { SITE_CONFIG } from '@/lib/siteConfig';
import { MarkdownRenderer } from '@/components/blog/MarkdownRenderer';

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

  const relatedPosts = getRelatedPosts(post.slug, post.category, 2);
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

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c'),
        }}
      />

      {/* Article Header */}
      <section className="relative overflow-hidden bg-[#FFF8F2] border-b border-[#FED7AA]/60 py-10 sm:py-14">
        <div
          className="absolute -top-28 right-0 w-[420px] h-[280px] rounded-full ember-glow-plane"
          aria-hidden="true"
        />
        <div className="relative z-10 max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 space-y-5">
          <Link
            href={blogHomeHref}
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#C2410C] hover:text-[#9A3412] transition-colors"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            <span>Back to all articles</span>
          </Link>

          <div className="max-w-3xl space-y-4">
            <div className="flex flex-wrap items-center gap-3 text-xs font-semibold">
              <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-white border border-[#FED7AA] text-[#C2410C]">
                <Tag className="w-3.5 h-3.5" aria-hidden="true" />
                {post.category}
              </span>
              <span className="inline-flex items-center gap-1 text-[#57534E]">
                <Calendar className="w-3.5 h-3.5" aria-hidden="true" />
                {formatDisplay(post.publishedAt)}
              </span>
              <span className="inline-flex items-center gap-1 text-[#57534E]">
                <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                {post.readingTime}
              </span>
            </div>

            <h1 className="font-display text-3xl sm:text-4xl lg:text-[42px] font-bold tracking-tight text-[#1C1917] leading-[1.15]">
              {post.title}
            </h1>

            <p className="text-base sm:text-lg text-[#44403C] leading-relaxed">
              {post.excerpt}
            </p>

            <div className="pt-2 flex flex-wrap items-center gap-3 text-sm text-[#44403C]">
              <span className="inline-flex items-center gap-2 font-semibold text-[#1C1917]">
                <span className="w-8 h-8 rounded-full bg-[#FFF0E6] border border-[#FED7AA] inline-flex items-center justify-center text-[#C2410C]">
                  <User className="w-4 h-4" aria-hidden="true" />
                </span>
                <span>
                  {post.author}{' '}
                  <span className="font-normal text-[#57534E]">
                    ({post.authorRole})
                  </span>
                </span>
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* Main Content + Sidebar */}
      <section className="py-12 sm:py-16 bg-white">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-start">
          {/* Article Prose */}
          <article className="lg:col-span-8 space-y-8">
            {post.coverImage && (
              <figure className="overflow-hidden rounded-2xl border border-[#FED7AA]/80 bg-[#FFF8F2]/60 shadow-[0_24px_60px_-28px_rgba(28,25,23,0.2)]">
                <img
                  src={post.coverImage}
                  alt={post.coverImageAlt || post.title}
                  width={1200}
                  height={675}
                  fetchPriority="high"
                  decoding="async"
                  className="w-full aspect-[16/9] object-cover block"
                />
              </figure>
            )}

            <MarkdownRenderer blocks={post.blocks} />

            {/* Tags */}
            {post.tags.length > 0 && (
              <div className="pt-6 border-t border-[#FED7AA]/60 flex flex-wrap items-center gap-2">
                {post.tags.map((tag) => (
                  <span
                    key={tag}
                    className="px-3 py-1 rounded-lg bg-[#FFF8F2] border border-[#FED7AA]/70 text-xs font-semibold text-[#57534E]"
                  >
                    {tag}
                  </span>
                ))}
              </div>
            )}
          </article>

          {/* Sticky Sidebar */}
          <aside className="lg:col-span-4 lg:sticky lg:top-24 space-y-6">
            {tocHeadings.length > 0 && (
              <nav
                aria-label="Table of contents"
                className="rounded-2xl bg-[#FFF8F2] border border-[#FED7AA]/70 p-5 space-y-3"
              >
                <p className="font-display text-xs font-bold uppercase tracking-wider text-[#C2410C]">
                  On this page
                </p>
                <ul className="space-y-2 text-sm">
                  {tocHeadings.map((heading) => (
                    <li key={heading.id}>
                      <a
                        href={`#${heading.id}`}
                        className="text-[#44403C] hover:text-[#C2410C] transition-colors leading-snug block"
                      >
                        {heading.text}
                      </a>
                    </li>
                  ))}
                </ul>
              </nav>
            )}

            <div className="rounded-2xl bg-white border border-[#FED7AA]/80 p-6 shadow-[0_18px_40px_-22px_rgba(28,25,23,0.16)] space-y-4">
              <p className="text-xs font-bold uppercase tracking-wider text-[#C2410C]">
                VigilAMC Platform
              </p>
              <h2 className="font-display text-xl font-bold text-[#1C1917] leading-snug">
                Digitize your fire AMC registers
              </h2>
              <p className="text-sm text-[#44403C] leading-relaxed">
                Run offline basement checklists, capture GPS-stamped photos, and prepare A4 inspection reports with a GST repair quote on your letterhead.
              </p>
              <div className="flex flex-col gap-2.5 pt-1">
                <a
                  href={`${SITE_CONFIG.SITE_URL}/contact`}
                  className="btn-flame min-h-[44px] w-full rounded-xl text-white text-sm font-bold inline-flex items-center justify-center gap-1.5"
                >
                  <span>Book a 15-min walkthrough</span>
                  <ArrowUpRight className="w-4 h-4" aria-hidden="true" />
                </a>
                <a
                  href={`${SITE_CONFIG.SITE_URL}/sample-report`}
                  className="min-h-[40px] w-full text-sm font-semibold text-[#C2410C] hover:text-[#9A3412] underline underline-offset-4 inline-flex items-center justify-center"
                >
                  Open the sample report
                </a>
              </div>
            </div>
          </aside>
        </div>
      </section>

      {/* Related Articles */}
      {relatedPosts.length > 0 && (
        <section className="py-12 sm:py-16 bg-[#FFF8F2]/60 border-t border-[#FED7AA]/50">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 space-y-6">
            <div className="flex items-center justify-between gap-4">
              <h2 className="font-display text-2xl font-bold text-[#1C1917]">
                More from the VigilAMC Blog
              </h2>
              <Link
                href={blogHomeHref}
                className="text-sm font-bold text-[#C2410C] hover:text-[#9A3412] inline-flex items-center gap-1"
              >
                <span>All articles</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </Link>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {relatedPosts.map((related) => (
                <article
                  key={related.slug}
                  className="rounded-2xl bg-white border border-[#FED7AA]/70 overflow-hidden flex flex-col justify-between shadow-sm hover:border-[#EA580C]/50 transition-colors group"
                >
                  {related.coverImage && (
                    <Link
                      href={articleHref(related.slug)}
                      className="block overflow-hidden border-b border-[#FED7AA]/60 bg-[#FFF8F2]"
                    >
                      <img
                        src={related.coverImage}
                        alt={related.coverImageAlt || related.title}
                        width={1200}
                        height={675}
                        loading="lazy"
                        decoding="async"
                        className="w-full aspect-[16/9] object-cover transition-transform duration-300 group-hover:scale-[1.02]"
                      />
                    </Link>
                  )}
                  <div className="p-6 flex-1 flex flex-col justify-between gap-4">
                    <div className="space-y-2.5">
                      <div className="flex items-center gap-3 text-xs font-semibold text-[#57534E]">
                        <span className="px-2.5 py-0.5 rounded-md bg-[#FFF4EC] text-[#C2410C]">
                          {related.category}
                        </span>
                        <span>{formatDisplay(related.publishedAt)}</span>
                        <span>{related.readingTime}</span>
                      </div>
                      <h3 className="font-display text-lg font-bold text-[#1C1917] leading-snug">
                        <Link
                          href={articleHref(related.slug)}
                          className="hover:text-[#C2410C] transition-colors"
                        >
                          {related.title}
                        </Link>
                      </h3>
                      <p className="text-sm text-[#44403C] leading-relaxed">
                        {related.excerpt}
                      </p>
                    </div>
                    <Link
                      href={articleHref(related.slug)}
                      className="inline-flex items-center gap-1.5 text-sm font-bold text-[#C2410C] hover:text-[#9A3412]"
                    >
                      <span>Read article</span>
                      <ArrowRight className="w-4 h-4" aria-hidden="true" />
                    </Link>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>
      )}
    </>
  );
}
