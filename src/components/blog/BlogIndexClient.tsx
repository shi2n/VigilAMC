'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, Calendar, Clock, Search, Tag } from 'lucide-react';
import type { BlogPostMeta } from '@/lib/blog';
import { formatDisplay } from '@/lib/dates';

interface BlogIndexClientProps {
  posts: BlogPostMeta[];
  categories: string[];
  basePath: string;
}

export function BlogIndexClient({
  posts,
  categories,
  basePath,
}: BlogIndexClientProps) {
  const [activeCategory, setActiveCategory] = useState<string>('All');
  const [query, setQuery] = useState<string>('');

  const articleHref = (slug: string) =>
    basePath ? `${basePath}/${slug}` : `/${slug}`;

  const filteredPosts = useMemo(() => {
    const q = query.trim().toLowerCase();
    return posts.filter((post) => {
      const matchesCat =
        activeCategory === 'All' || post.category === activeCategory;
      if (!matchesCat) return false;
      if (!q) return true;
      const haystack = [
        post.title,
        post.excerpt,
        post.category,
        ...post.tags,
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [posts, activeCategory, query]);

  const featuredPost =
    activeCategory === 'All' && !query.trim()
      ? filteredPosts.find((p) => p.featured) || filteredPosts[0]
      : null;

  const listPosts = featuredPost
    ? filteredPosts.filter((p) => p.slug !== featuredPost.slug)
    : filteredPosts;

  return (
    <div className="space-y-10">
      {/* Category Filters + Search */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div
          className="flex flex-wrap items-center gap-2"
          role="tablist"
          aria-label="Filter articles by category"
        >
          {['All', ...categories].map((category) => {
            const isSelected = activeCategory === category;
            return (
              <button
                key={category}
                type="button"
                role="tab"
                aria-selected={isSelected}
                onClick={() => setActiveCategory(category)}
                className={`min-h-[40px] px-4 py-2 rounded-xl text-sm font-semibold transition-all focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#EA580C] ${
                  isSelected
                    ? 'bg-[#C2410C] text-white shadow-sm'
                    : 'bg-white border border-[#FED7AA]/80 text-[#44403C] hover:bg-[#FFF4EC] hover:text-[#C2410C]'
                }`}
              >
                {category}
              </button>
            );
          })}
        </div>

        <div className="relative w-full sm:w-72">
          <Search
            className="w-4 h-4 text-[#78716C] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search IS 2190, Form B, GPS..."
            aria-label="Search blog articles"
            className="glass-input w-full h-11 pl-10 pr-4 rounded-xl text-sm placeholder:text-[#78716C]"
          />
        </div>
      </div>

      {/* Featured Spotlight */}
      {featuredPost && (
        <article className="relative overflow-hidden rounded-3xl bg-white border border-[#FED7AA]/80 shadow-[0_24px_60px_-24px_rgba(28,25,23,0.14)] p-6 sm:p-8 lg:p-10 group">
          <div
            className="absolute -top-24 -right-24 w-72 h-72 rounded-full ember-glow-plane"
            aria-hidden="true"
          />
          <div
            className={`relative z-10 ${
              featuredPost.coverImage
                ? 'grid grid-cols-1 lg:grid-cols-12 gap-7 lg:gap-8 items-center'
                : 'max-w-3xl'
            }`}
          >
            <div
              className={`${
                featuredPost.coverImage ? 'lg:col-span-7 order-2 lg:order-1' : ''
              } space-y-4`}
            >
              <div className="flex flex-wrap items-center gap-3 text-xs font-semibold">
                <span className="inline-flex items-center px-3 py-1 rounded-full bg-[#FFF4EC] border border-[#FED7AA] text-[#C2410C] uppercase tracking-wider">
                  Featured Guide
                </span>
                <span className="inline-flex items-center gap-1 text-[#C2410C]">
                  <Tag className="w-3.5 h-3.5" aria-hidden="true" />
                  {featuredPost.category}
                </span>
                <span className="inline-flex items-center gap-1 text-[#57534E]">
                  <Calendar className="w-3.5 h-3.5" aria-hidden="true" />
                  {formatDisplay(featuredPost.publishedAt)}
                </span>
                <span className="inline-flex items-center gap-1 text-[#57534E]">
                  <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                  {featuredPost.readingTime}
                </span>
              </div>

              <h2 className="font-display text-2xl sm:text-3xl lg:text-4xl font-bold tracking-tight text-[#1C1917] leading-tight">
                <Link
                  href={articleHref(featuredPost.slug)}
                  className="hover:text-[#C2410C] transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#EA580C] rounded"
                >
                  {featuredPost.title}
                </Link>
              </h2>

              <p className="text-base sm:text-lg text-[#44403C] leading-relaxed">
                {featuredPost.excerpt}
              </p>

              <div className="pt-2 flex flex-wrap items-center justify-between gap-4">
                <div className="flex flex-wrap items-center gap-2">
                  {featuredPost.tags.map((tag) => (
                    <span
                      key={tag}
                      className="px-2.5 py-1 rounded-lg bg-[#FFF8F2] border border-[#FED7AA]/70 text-xs font-medium text-[#57534E]"
                    >
                      {tag}
                    </span>
                  ))}
                </div>

                <Link
                  href={articleHref(featuredPost.slug)}
                  className="btn-flame inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-bold text-white"
                >
                  <span>Read guide</span>
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </Link>
              </div>
            </div>

            {featuredPost.coverImage && (
              <Link
                href={articleHref(featuredPost.slug)}
                className="lg:col-span-5 order-1 lg:order-2 block overflow-hidden rounded-2xl border border-[#FED7AA]/80 bg-[#FFF8F2]"
              >
                <img
                  src={featuredPost.coverImage}
                  alt={featuredPost.coverImageAlt || featuredPost.title}
                  width={1200}
                  height={675}
                  fetchPriority="high"
                  decoding="async"
                  className="w-full aspect-[16/9] object-cover transition-transform duration-300 group-hover:scale-[1.02]"
                />
              </Link>
            )}
          </div>
        </article>
      )}

      {/* Article Grid */}
      {listPosts.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {listPosts.map((post) => (
            <article
              key={post.slug}
              className="corp-card bg-white/90 overflow-hidden flex flex-col justify-between border border-[#FED7AA]/70"
            >
              {post.coverImage && (
                <Link
                  href={articleHref(post.slug)}
                  className="block overflow-hidden border-b border-[#FED7AA]/60 bg-[#FFF8F2]"
                >
                  <img
                    src={post.coverImage}
                    alt={post.coverImageAlt || post.title}
                    width={1200}
                    height={675}
                    loading="lazy"
                    decoding="async"
                    className="w-full aspect-[16/9] object-cover hover:scale-[1.02] transition-transform duration-300"
                  />
                </Link>
              )}

              <div className="p-6 sm:p-7 flex-1 flex flex-col justify-between gap-5">
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center gap-3 text-xs font-semibold">
                    <span className="px-2.5 py-1 rounded-lg bg-[#FFF4EC] text-[#C2410C] border border-[#FED7AA]/70">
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

                  <h3 className="font-display text-xl font-bold text-[#1C1917] leading-snug">
                    <Link
                      href={articleHref(post.slug)}
                      className="hover:text-[#C2410C] transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#EA580C] rounded"
                    >
                      {post.title}
                    </Link>
                  </h3>

                  <p className="text-sm text-[#44403C] leading-relaxed">
                    {post.excerpt}
                  </p>
                </div>

                <div className="pt-4 border-t border-[#FED7AA]/50 flex items-center justify-between gap-3">
                  <span className="text-xs font-medium text-[#57534E]">
                    By {post.author}
                  </span>
                  <Link
                    href={articleHref(post.slug)}
                    className="inline-flex items-center gap-1.5 text-sm font-bold text-[#C2410C] hover:text-[#9A3412] transition-colors"
                  >
                    <span>Read article</span>
                    <ArrowRight className="w-4 h-4" aria-hidden="true" />
                  </Link>
                </div>
              </div>
            </article>
          ))}
        </div>
      ) : (
        !featuredPost && (
          <div className="rounded-2xl bg-[#FFF8F2] border border-[#FED7AA]/80 p-10 text-center space-y-3">
            <p className="font-display text-lg font-bold text-[#1C1917]">
              No matching articles found
            </p>
            <p className="text-sm text-[#44403C]">
              Try a different keyword or reset the category filter.
            </p>
            <button
              type="button"
              onClick={() => {
                setActiveCategory('All');
                setQuery('');
              }}
              className="btn-ghost-flame px-4 py-2 rounded-xl text-sm font-bold"
            >
              Show all articles
            </button>
          </div>
        )
      )}
    </div>
  );
}
