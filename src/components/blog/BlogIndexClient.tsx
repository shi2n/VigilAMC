'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  ArrowUpRight,
  Calendar,
  Clock,
  Flame,
  RotateCcw,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import { LayoutGroup, motion, useReducedMotion } from 'motion/react';
import type { BlogPostMeta } from '@/lib/blog';
import { formatDisplay } from '@/lib/dates';
import { BlogEditorialCover } from '@/components/blog/BlogEditorialCover';
import { BlogArticleCard } from '@/components/blog/BlogArticleCard';

interface BlogIndexClientProps {
  posts: BlogPostMeta[];
  categories: string[];
  basePath: string;
}

const QUICK_TOPICS = ['IS 2190', 'IS 2189', 'Form B', 'Fire NOC', 'Hydrant'];

export function BlogIndexClient({
  posts,
  categories,
  basePath,
}: BlogIndexClientProps) {
  const [activeCategory, setActiveCategory] = useState<string>('All');
  const [query, setQuery] = useState<string>('');
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const prefersReducedMotion = useReducedMotion();

  const articleHref = (slug: string) =>
    basePath ? `${basePath}/${slug}` : `/${slug}`;

  // Keyboard shortcut "/" to focus the hero glass search bar
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (
        e.key === '/' &&
        !e.metaKey &&
        !e.ctrlKey &&
        !e.altKey &&
        document.activeElement?.tagName !== 'INPUT' &&
        document.activeElement?.tagName !== 'TEXTAREA' &&
        !(document.activeElement as HTMLElement | null)?.isContentEditable
      ) {
        e.preventDefault();
        requestAnimationFrame(() => {
          searchInputRef.current?.focus();
        });
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const normalizedQuery = query.trim().toLowerCase();

  // Count matching articles per category for the floating pill badges
  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = { All: 0 };
    for (const cat of categories) counts[cat] = 0;

    for (const post of posts) {
      if (normalizedQuery) {
        const haystack = [
          post.title,
          post.excerpt,
          post.category,
          post.author,
          ...post.tags,
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(normalizedQuery)) continue;
      }
      counts.All = (counts.All || 0) + 1;
      if (post.category) {
        counts[post.category] = (counts[post.category] || 0) + 1;
      }
    }
    return counts;
  }, [posts, categories, normalizedQuery]);

  const filteredPosts = useMemo(() => {
    return posts.filter((post) => {
      const matchesCat =
        activeCategory === 'All' || post.category === activeCategory;
      if (!matchesCat) return false;
      if (!normalizedQuery) return true;
      const haystack = [
        post.title,
        post.excerpt,
        post.category,
        post.author,
        ...post.tags,
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(normalizedQuery);
    });
  }, [posts, activeCategory, normalizedQuery]);

  // Select 3 featured posts for the Asymmetric Bento Grid when on "All" without an active search query
  const showBento = activeCategory === 'All' && !normalizedQuery && filteredPosts.length >= 3;

  const bentoPosts = useMemo(() => {
    if (!showBento) return [];
    const prioritized = [
      ...filteredPosts.filter((p) => p.featured),
      ...filteredPosts.filter((p) => !p.featured),
    ];
    return prioritized.slice(0, 3);
  }, [showBento, filteredPosts]);

  const bentoSlugs = useMemo(
    () => new Set(bentoPosts.map((p) => p.slug)),
    [bentoPosts]
  );

  const gridPosts = useMemo(() => {
    if (!showBento) return filteredPosts;
    return filteredPosts.filter((p) => !bentoSlugs.has(p.slug));
  }, [showBento, filteredPosts, bentoSlugs]);

  const [bentoPrimary, bentoSecondaryTop, bentoSecondaryBottom] = bentoPosts;

  return (
    <div>
      {/* ====================================================================
          1. BLOG HERO SECTION ("VigilAMC Insights")
          Animated warm mesh gradient, floating blurred caustic light orbs,
          and integrated Liquid Glass Search Bar
          ==================================================================== */}
      <section
        data-testid="blog-insights-hero"
        className="blog-hero-mesh relative border-b border-[#FED7AA]/55 pt-10 pb-9 sm:pt-14 sm:pb-12"
      >
        {/* Architectural grid refraction + Floating blurred light orbs */}
        <div
          aria-hidden="true"
          className="blog-hero-grid-pattern pointer-events-none absolute inset-0"
        />
        <div
          aria-hidden="true"
          className="blog-mesh-orb-a pointer-events-none absolute -top-16 left-[8%] w-[360px] h-[260px] rounded-full"
        />
        <div
          aria-hidden="true"
          className="blog-mesh-orb-b pointer-events-none absolute top-6 right-[6%] w-[420px] h-[280px] rounded-full"
        />
        <div
          aria-hidden="true"
          className="blog-mesh-orb-c pointer-events-none absolute -bottom-16 left-[42%] w-[340px] h-[220px] rounded-full"
        />

        <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-7 lg:gap-10 items-end">
            {/* Editorial Masthead Typography */}
            <div className="lg:col-span-7 space-y-4">
              <div className="inline-flex flex-wrap items-center gap-2">
                <span className="lg-pill inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-semibold text-[#C2410C]">
                  <Flame className="w-3.5 h-3.5 text-[#EA580C]" aria-hidden="true" />
                  <span>Fire safety engineering &amp; statutory compliance</span>
                </span>
                <span className="hidden sm:inline-flex items-center px-2.5 py-1 rounded-full bg-white/75 border border-[#FED7AA]/70 text-[11.5px] font-mono font-medium text-[#57534E] tabular-nums">
                  {posts.length} field guides
                </span>
              </div>

              <h1 className="font-display text-4xl sm:text-5xl lg:text-[58px] font-bold tracking-[-0.035em] text-[#1C1917] leading-[1.06]">
                VigilAMC Insights
              </h1>

              <p className="text-base sm:text-[17.5px] text-[#44403C] leading-[1.65] max-w-2xl">
                Practical checklists, Indian BIS and NBC 2016 standards, and field workflows for IS 2190 servicing, IS 2189 alarm reliability, and Form B audits.
              </p>
            </div>

            {/* Premium Liquid Glass Search Bar + Quick Topics */}
            <div className="lg:col-span-5 w-full space-y-3">
              <div className="blog-glass-search-shell flex items-center px-4 h-14">
                <Search
                  className="w-5 h-5 text-[#C2410C] shrink-0 mr-3"
                  aria-hidden="true"
                />
                <input
                  ref={searchInputRef}
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search IS 2190, Form B, false alarms, hydrants..."
                  aria-label="Search VigilAMC Insights articles"
                  data-testid="blog-hero-search-input"
                  className="w-full bg-transparent text-[#1C1917] placeholder:text-[#78716C] text-sm sm:text-[15px] font-medium focus:outline-none"
                />
                {query ? (
                  <button
                    type="button"
                    onClick={() => {
                      setQuery('');
                      searchInputRef.current?.focus();
                    }}
                    aria-label="Clear search query"
                    className="ml-2 w-7 h-7 rounded-full bg-[#FFF4EC] hover:bg-[#FFEDD5] border border-[#FED7AA] inline-flex items-center justify-center text-[#C2410C] transition-colors shrink-0 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                ) : (
                  <kbd
                    aria-hidden="true"
                    className="hidden sm:inline-flex ml-2 px-2 py-0.5 rounded-md bg-white/90 border border-[#FED7AA]/90 font-mono text-[11px] font-semibold text-[#78716C] shadow-[inset_0_1px_0_#fff] shrink-0"
                  >
                    /
                  </kbd>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                <span className="text-[#78716C] font-medium mr-1">Popular:</span>
                {QUICK_TOPICS.map((topic) => {
                  const isTopicActive =
                    normalizedQuery === topic.toLowerCase();
                  return (
                    <button
                      key={topic}
                      type="button"
                      onClick={() =>
                        setQuery(isTopicActive ? '' : topic)
                      }
                      className={`px-2.5 py-1 rounded-full font-medium transition-all cursor-pointer ${
                        isTopicActive
                          ? 'bg-[#C2410C] text-white shadow-sm'
                          : 'bg-white/80 hover:bg-white text-[#44403C] hover:text-[#C2410C] border border-[#FED7AA]/75'
                      }`}
                    >
                      {topic}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ====================================================================
          2. ASYMMETRIC BENTO GRID — FEATURED ARTICLES
          1 Large Featured Article on Left + 2 Smaller Stacked Articles on Right
          ==================================================================== */}
      {showBento && bentoPrimary && bentoSecondaryTop && bentoSecondaryBottom && (
        <section
          aria-label="Featured articles"
          data-testid="blog-bento-featured"
          className="pt-8 sm:pt-11 pb-4"
        >
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-5">
            <div className="flex items-center justify-between gap-4">
              <div className="inline-flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-[#EA580C]" aria-hidden="true" />
                <h2 className="font-display text-sm sm:text-base font-bold text-[#1C1917] tracking-tight">
                  Featured Stories
                </h2>
              </div>
              <span className="hidden sm:inline text-xs font-medium text-[#78716C]">
                Editor&apos;s picks for facility &amp; AMC teams
              </span>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-6 items-stretch">
              {/* LEFT: Primary Large Featured Bento Card (col-span-7) */}
              <article className="blog-bento-card lg:col-span-7 flex flex-col justify-between group min-h-[450px] sm:min-h-[520px] lg:min-h-[590px]">
                {/* Full-bleed Visual Canvas */}
                <Link
                  href={articleHref(bentoPrimary.slug)}
                  aria-label={bentoPrimary.title}
                  className="relative flex-1 min-h-[250px] sm:min-h-[330px] lg:min-h-[365px] w-full block overflow-hidden"
                >
                  <div className="absolute inset-0">
                    <BlogEditorialCover
                      slug={bentoPrimary.slug}
                      title={bentoPrimary.title}
                      category={bentoPrimary.category}
                      fallbackSrc={bentoPrimary.coverImage}
                      alt={bentoPrimary.coverImageAlt || bentoPrimary.title}
                      priority
                      variant="bento-primary"
                    />
                  </div>

                  {/* Soft bottom seam transition */}
                  <div
                    aria-hidden="true"
                    className="blog-bento-readability-overlay pointer-events-none absolute inset-x-0 bottom-0 h-8"
                  />

                  {/* Top Row: Frosted Category Badges + Animated Circular Glass Arrow Button */}
                  <div className="relative z-20 p-5 sm:p-6 flex items-start justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="blog-category-pill-active inline-flex items-center px-3 py-1 rounded-full text-xs font-bold text-white">
                        Featured
                      </span>
                      <span className="blog-frosted-badge inline-flex items-center px-3 py-1 rounded-full text-xs font-semibold text-[#9A3412]">
                        {bentoPrimary.category}
                      </span>
                    </div>

                    <span
                      aria-hidden="true"
                      className="blog-glass-circle-arrow w-11 h-11 shrink-0"
                    >
                      <ArrowUpRight className="w-5 h-5" />
                    </span>
                  </div>
                </Link>

                {/* Luminous Frosted Liquid Glass Editorial Overlay Deck */}
                <div className="blog-bento-glass-deck relative z-20 p-6 sm:p-8 space-y-3.5">
                  <div className="flex flex-wrap items-center gap-3 text-xs font-medium text-[#57534E]">
                    <span className="inline-flex items-center gap-1.5 tabular-nums">
                      <Calendar className="w-3.5 h-3.5 text-[#EA580C]" aria-hidden="true" />
                      <span>{formatDisplay(bentoPrimary.publishedAt)}</span>
                    </span>
                    <span className="w-1 h-1 rounded-full bg-[#D6D3D1]" aria-hidden="true" />
                    <span className="inline-flex items-center gap-1.5 tabular-nums">
                      <Clock className="w-3.5 h-3.5 text-[#EA580C]" aria-hidden="true" />
                      <span>{bentoPrimary.readingTime}</span>
                    </span>
                    <span className="w-1 h-1 rounded-full bg-[#D6D3D1]" aria-hidden="true" />
                    <span className="font-semibold text-[#1C1917]">
                      By {bentoPrimary.author}
                    </span>
                  </div>

                  <h3 className="font-display text-2xl sm:text-[28px] lg:text-[30px] font-bold tracking-[-0.025em] text-[#1C1917] leading-[1.18]">
                    <Link
                      href={articleHref(bentoPrimary.slug)}
                      className="hover:text-[#C2410C] transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#EA580C] rounded"
                    >
                      {bentoPrimary.title}
                    </Link>
                  </h3>

                  <p className="text-sm sm:text-[15.5px] text-[#44403C] leading-[1.62] line-clamp-2 max-w-2xl">
                    {bentoPrimary.excerpt}
                  </p>
                </div>
              </article>

              {/* RIGHT: Two Smaller Stacked Featured Bento Cards (col-span-5) */}
              <div className="lg:col-span-5 flex flex-col gap-5 lg:gap-6">
                {[bentoSecondaryTop, bentoSecondaryBottom].map((post) => (
                  <article
                    key={post.slug}
                    className="blog-bento-card flex-1 flex flex-col justify-between group min-h-[280px]"
                  >
                    <Link
                      href={articleHref(post.slug)}
                      aria-label={post.title}
                      className="relative h-44 sm:h-48 lg:h-auto lg:flex-1 lg:min-h-[184px] w-full block overflow-hidden"
                    >
                      <div className="absolute inset-0">
                        <BlogEditorialCover
                          slug={post.slug}
                          title={post.title}
                          category={post.category}
                          fallbackSrc={post.coverImage}
                          alt={post.coverImageAlt || post.title}
                          priority
                          variant="bento-secondary"
                        />
                      </div>

                      <div
                        aria-hidden="true"
                        className="blog-bento-readability-overlay pointer-events-none absolute inset-x-0 bottom-0 h-7"
                      />

                      <div className="relative z-20 p-4 sm:p-5 flex items-start justify-between gap-3">
                        <span className="blog-frosted-badge inline-flex items-center px-3 py-1 rounded-full text-[11.5px] font-semibold text-[#9A3412]">
                          {post.category}
                        </span>
                        <span
                          aria-hidden="true"
                          className="blog-glass-circle-arrow w-9 h-9 shrink-0"
                        >
                          <ArrowUpRight className="w-4 h-4" />
                        </span>
                      </div>
                    </Link>

                    <div className="blog-bento-glass-deck relative z-20 p-5 sm:px-6 sm:py-5 space-y-2">
                      <div className="flex items-center gap-2.5 text-[11.5px] font-medium text-[#57534E]">
                        <span className="tabular-nums">
                          {formatDisplay(post.publishedAt)}
                        </span>
                        <span className="w-1 h-1 rounded-full bg-[#D6D3D1]" aria-hidden="true" />
                        <span className="tabular-nums">{post.readingTime}</span>
                      </div>

                      <h3 className="font-display text-lg sm:text-[19px] font-bold tracking-[-0.018em] text-[#1C1917] leading-[1.28] line-clamp-2">
                        <Link
                          href={articleHref(post.slug)}
                          className="hover:text-[#C2410C] transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#EA580C] rounded"
                        >
                          {post.title}
                        </Link>
                      </h3>
                    </div>
                  </article>
                ))}
              </div>
            </div>
          </div>
        </section>
      )}

      {/* ====================================================================
          3. STICKY FLOATING LIQUID GLASS CATEGORY PILL NAVIGATION
          Dynamic categories, glossy orange sliding indicator, mobile horizontal scroll
          ==================================================================== */}
      <div
        data-testid="blog-sticky-category-nav"
        className="sticky top-[64px] z-40 py-3 bg-gradient-to-b from-[#FFFDFB]/92 via-[#FFFDFB]/80 to-transparent backdrop-blur-[4px]"
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
          <div
            data-scroll-x="true"
            className="blog-no-scrollbar overflow-x-auto max-w-full py-0.5"
          >
            <LayoutGroup id="blog-category-pills">
              <div
                role="tablist"
                aria-label="Filter articles by category"
                className="blog-category-dock inline-flex items-center gap-1 p-1.5 rounded-full"
              >
                {['All', ...categories].map((category) => {
                  const isSelected = activeCategory === category;
                  const count = categoryCounts[category] ?? 0;
                  return (
                    <button
                      key={category}
                      type="button"
                      role="tab"
                      aria-selected={isSelected}
                      onClick={() => setActiveCategory(category)}
                      className={`relative min-h-[38px] px-4 py-1.5 rounded-full text-xs sm:text-[13px] font-semibold whitespace-nowrap transition-colors duration-200 cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#EA580C] ${
                        isSelected
                          ? 'text-white'
                          : 'text-[#44403C] hover:text-[#1C1917]'
                      }`}
                    >
                      {isSelected && (
                        <motion.span
                          layoutId="blog-active-category-indicator"
                          className="blog-category-pill-active absolute inset-0 rounded-full"
                          transition={
                            prefersReducedMotion
                              ? { duration: 0 }
                              : { type: 'spring', stiffness: 430, damping: 34 }
                          }
                        />
                      )}
                      <span className="relative z-10 inline-flex items-center gap-1.5">
                        <span>{category}</span>
                        <span
                          className={`font-mono text-[11px] tabular-nums px-1.5 py-0.2 rounded-full ${
                            isSelected
                              ? 'bg-white/22 text-white'
                              : 'bg-[#FFF3E8] text-[#9A3412]/80'
                          }`}
                        >
                          {count}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </LayoutGroup>
          </div>

          {(activeCategory !== 'All' || normalizedQuery) && (
            <button
              type="button"
              onClick={() => {
                setActiveCategory('All');
                setQuery('');
              }}
              className="hidden md:inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-white/90 border border-[#FED7AA] text-xs font-semibold text-[#C2410C] hover:bg-[#FFF4EC] transition-colors shrink-0 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Reset</span>
            </button>
          )}
        </div>
      </div>

      {/* ====================================================================
          4. 3-COLUMN LIQUID GLASS ARTICLE CARDS + EMPTY SEARCH RESULTS
          ==================================================================== */}
      <section
        aria-label="Blog articles"
        className="pt-4 pb-14 sm:pb-20"
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-6">
          {/* Active Section / Filter Readout */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="font-display text-lg sm:text-xl font-bold text-[#1C1917] tracking-tight">
              {normalizedQuery
                ? `Search results for "${query.trim()}"`
                : activeCategory === 'All'
                ? 'Latest Guides & Checklists'
                : `${activeCategory} Guides`}
            </h2>
            <span className="text-xs font-medium text-[#78716C] tabular-nums">
              Showing {filteredPosts.length}{' '}
              {filteredPosts.length === 1 ? 'article' : 'articles'}
            </span>
          </div>

          {gridPosts.length > 0 ? (
            <motion.div
              key={`${activeCategory}-${normalizedQuery}`}
              initial={prefersReducedMotion ? false : { opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.26, ease: [0.22, 1, 0.36, 1] }}
              data-testid="blog-article-grid"
              className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 lg:gap-7"
            >
              {gridPosts.map((post, idx) => (
                <BlogArticleCard
                  key={post.slug}
                  post={post}
                  href={articleHref(post.slug)}
                  priority={!showBento && idx < 3}
                />
              ))}
            </motion.div>
          ) : (
            !showBento && (
              <div
                data-testid="blog-empty-search"
                className="blog-floating-glass-panel rounded-[24px] p-10 sm:p-14 text-center max-w-2xl mx-auto space-y-5"
              >
                <div className="lg-icon-well w-14 h-14 mx-auto rounded-2xl flex items-center justify-center text-[#EA580C]">
                  <Search className="w-6 h-6" aria-hidden="true" />
                </div>

                <div className="space-y-2">
                  <h3 className="font-display text-xl sm:text-2xl font-bold text-[#1C1917] tracking-tight">
                    No guides matched your filter
                  </h3>
                  <p className="text-sm sm:text-base text-[#44403C] leading-relaxed max-w-md mx-auto">
                    {query.trim()
                      ? `We could not find an article matching "${query.trim()}"${
                          activeCategory !== 'All'
                            ? ` in ${activeCategory}`
                            : ''
                        }.`
                      : `There are currently no articles under ${activeCategory}.`}{' '}
                    Try one of these core compliance topics or view the full archive.
                  </p>
                </div>

                <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                  {QUICK_TOPICS.map((topic) => (
                    <button
                      key={topic}
                      type="button"
                      onClick={() => {
                        setActiveCategory('All');
                        setQuery(topic);
                      }}
                      className="px-3.5 py-1.5 rounded-full bg-[#FFF6EE] hover:bg-[#FFEDD5] border border-[#FED7AA] text-xs font-semibold text-[#C2410C] transition-colors cursor-pointer"
                    >
                      {topic}
                    </button>
                  ))}
                </div>

                <div className="pt-2">
                  <button
                    type="button"
                    onClick={() => {
                      setActiveCategory('All');
                      setQuery('');
                    }}
                    className="btn-flame inline-flex items-center gap-2 px-6 py-2.5 rounded-[15px] text-sm font-bold text-white cursor-pointer"
                  >
                    <RotateCcw className="w-4 h-4" aria-hidden="true" />
                    <span>Show all {posts.length} articles</span>
                  </button>
                </div>
              </div>
            )
          )}
        </div>
      </section>
    </div>
  );
}
