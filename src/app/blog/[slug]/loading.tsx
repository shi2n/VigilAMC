import React from 'react';

export default function BlogArticleLoading() {
  return (
    <div className="w-full" aria-busy="true" aria-label="Loading article">
      <section className="blog-hero-mesh border-b border-[#FED7AA]/45 pt-10 pb-12">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 space-y-5">
          <div className="blog-skeleton h-5 w-32 rounded-full" />
          <div className="flex gap-3">
            <div className="blog-skeleton h-7 w-28 rounded-full" />
            <div className="blog-skeleton h-7 w-24 rounded-full" />
          </div>
          <div className="blog-skeleton h-12 sm:h-14 w-full rounded-2xl" />
          <div className="blog-skeleton h-10 w-3/4 rounded-2xl" />
          <div className="blog-skeleton h-6 w-full max-w-2xl rounded-xl" />
        </div>
      </section>

      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 -mt-4">
        <div className="blog-skeleton w-full aspect-[16/9] rounded-[24px]" />
      </div>

      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 grid grid-cols-1 lg:grid-cols-12 gap-10">
        <div className="lg:col-span-8 space-y-5 max-w-[760px]">
          <div className="blog-skeleton h-28 w-full rounded-[20px]" />
          <div className="blog-skeleton h-5 w-full rounded-lg" />
          <div className="blog-skeleton h-5 w-11/12 rounded-lg" />
          <div className="blog-skeleton h-5 w-4/5 rounded-lg" />
          <div className="blog-skeleton h-8 w-2/3 rounded-xl mt-6" />
          <div className="blog-skeleton h-5 w-full rounded-lg" />
          <div className="blog-skeleton h-5 w-10/12 rounded-lg" />
        </div>
        <div className="hidden lg:block lg:col-span-4 space-y-6">
          <div className="blog-skeleton h-64 w-full rounded-[20px]" />
          <div className="blog-skeleton h-52 w-full rounded-[20px]" />
        </div>
      </section>
    </div>
  );
}
