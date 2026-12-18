import React from 'react';
import Link from 'next/link';
import { ArrowRight, Calendar, Clock } from 'lucide-react';
import type { BlogPostMeta } from '@/lib/blog';
import { formatDisplay } from '@/lib/dates';
import { BlogEditorialCover } from '@/components/blog/BlogEditorialCover';

interface BlogArticleCardProps {
  post: BlogPostMeta;
  href: string;
  priority?: boolean;
}

export function BlogArticleCard({
  post,
  href,
  priority = false,
}: BlogArticleCardProps) {
  const authorInitial = (post.author || 'V').trim().charAt(0).toUpperCase();

  return (
    <article
      data-testid="blog-article-card"
      className="blog-article-card flex flex-col justify-between group h-full"
    >
      {/* 16:9 Editorial Cover with Frosted Category Pill */}
      <div>
        <Link
          href={href}
          tabIndex={-1}
          aria-hidden="true"
          className="relative block aspect-[16/9] w-full overflow-hidden border-b border-[#FED7AA]/55 bg-[#FFF8F2]"
        >
          <BlogEditorialCover
            slug={post.slug}
            title={post.title}
            category={post.category}
            fallbackSrc={post.coverImage}
            alt={post.coverImageAlt || post.title}
            priority={priority}
            variant="card"
          />

          {/* Top-left frosted glass category badge */}
          <div className="pointer-events-none absolute top-3.5 left-3.5 z-20">
            <span className="blog-frosted-badge inline-flex items-center px-3 py-1 rounded-full text-[11.5px] font-semibold text-[#9A3412]">
              {post.category}
            </span>
          </div>
        </Link>

        {/* Card Copy Body */}
        <div className="p-6 pb-4 space-y-3">
          <div className="flex flex-wrap items-center gap-3 text-xs font-medium text-[#57534E]">
            <span className="inline-flex items-center gap-1.5 tabular-nums">
              <Calendar className="w-3.5 h-3.5 text-[#EA580C]/80" aria-hidden="true" />
              <span>{formatDisplay(post.publishedAt)}</span>
            </span>
            <span className="w-1 h-1 rounded-full bg-[#D6D3D1]" aria-hidden="true" />
            <span className="inline-flex items-center gap-1.5 tabular-nums">
              <Clock className="w-3.5 h-3.5 text-[#EA580C]/80" aria-hidden="true" />
              <span>{post.readingTime}</span>
            </span>
          </div>

          <h3 className="font-display text-[19px] sm:text-[20px] font-bold tracking-[-0.015em] text-[#1C1917] leading-[1.32]">
            <Link
              href={href}
              className="hover:text-[#C2410C] transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#EA580C] rounded"
            >
              {post.title}
            </Link>
          </h3>

          <p className="text-sm text-[#44403C] leading-[1.65] line-clamp-3">
            {post.excerpt}
          </p>
        </div>
      </div>

      {/* Card Footer: Author + Animated Read Article Arrow */}
      <div className="px-6 pb-5 pt-3.5 mt-1 border-t border-[#FED7AA]/45 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <span
            aria-hidden="true"
            className="w-7 h-7 rounded-full bg-gradient-to-br from-[#FFF4EC] to-[#FFEDD5] border border-[#FED7AA] text-[#C2410C] font-display text-xs font-bold inline-flex items-center justify-center shrink-0 shadow-[inset_0_1px_0_rgba(255,255,255,0.95)]"
          >
            {authorInitial}
          </span>
          <div className="min-w-0">
            <span className="block text-xs font-semibold text-[#1C1917] truncate">
              {post.author}
            </span>
          </div>
        </div>

        <Link
          href={href}
          aria-label={`Read article: ${post.title}`}
          className="blog-read-link inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold text-[#C2410C] bg-[#FFF6EE]/90 border border-[#FED7AA]/70 group-hover:bg-[#FFF0E3] group-hover:border-[#EA580C]/35 transition-colors shrink-0 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#EA580C]"
        >
          <span>Read Article</span>
          <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
        </Link>
      </div>
    </article>
  );
}
