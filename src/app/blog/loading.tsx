import React from 'react';

export default function BlogIndexLoading() {
  return (
    <div className="w-full" aria-busy="true" aria-label="Loading VigilAMC Insights">
      {/* Hero Skeleton */}
      <section className="blog-hero-mesh border-b border-[#FED7AA]/50 py-12 sm:py-16">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-6">
          <div className="blog-skeleton h-7 w-40 rounded-full" />
          <div className="blog-skeleton h-12 sm:h-16 w-72 sm:w-[460px] rounded-2xl" />
          <div className="blog-skeleton h-6 w-full max-w-xl rounded-xl" />
          <div className="blog-skeleton h-14 w-full max-w-2xl rounded-[20px]" />
        </div>
      </section>

      {/* Bento Skeleton */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-10 pb-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 blog-skeleton h-[440px] lg:h-[520px] rounded-[24px]" />
          <div className="lg:col-span-5 flex flex-col gap-6">
            <div className="blog-skeleton flex-1 min-h-[245px] rounded-[24px]" />
            <div className="blog-skeleton flex-1 min-h-[245px] rounded-[24px]" />
          </div>
        </div>
      </section>

      {/* Category Pill Bar + 3-Col Cards Skeleton */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
        <div className="blog-skeleton h-12 w-full max-w-2xl rounded-full" />
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 lg:gap-7">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div
              key={idx}
              className="rounded-[22px] border border-[#FED7AA]/50 bg-white/80 p-4 space-y-4"
            >
              <div className="blog-skeleton w-full aspect-[16/9] rounded-2xl" />
              <div className="blog-skeleton h-4 w-28 rounded-full" />
              <div className="blog-skeleton h-6 w-11/12 rounded-lg" />
              <div className="blog-skeleton h-4 w-full rounded-lg" />
              <div className="blog-skeleton h-4 w-3/4 rounded-lg" />
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
