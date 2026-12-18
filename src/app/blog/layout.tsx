import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { SITE_CONFIG } from '@/lib/siteConfig';
import { BlogHeader } from '@/components/blog/BlogHeader';
import { BlogFooter } from '@/components/blog/BlogFooter';
import './blog-editorial.css';

export const metadata: Metadata = {
  metadataBase: new URL(SITE_CONFIG.BLOG_URL),
  title: {
    default: 'VigilAMC Blog | Fire Safety AMC, IS 2190 & Form B Guides',
    template: '%s | VigilAMC Blog',
  },
  description:
    'Practical guides on IS 2190 fire extinguisher maintenance, Form B compliance, hydrant inspections, and field operations for Indian fire-safety AMC agencies.',
  alternates: {
    canonical: SITE_CONFIG.BLOG_URL,
    types: {
      'application/rss+xml': `${SITE_CONFIG.BLOG_URL}/rss.xml`,
    },
  },
  openGraph: {
    title: 'VigilAMC Blog | Fire Safety AMC, IS 2190 & Form B Guides',
    description:
      'Practical guides on IS 2190 fire extinguisher maintenance, Form B compliance, hydrant inspections, and field operations for Indian fire-safety AMC agencies.',
    url: SITE_CONFIG.BLOG_URL,
    siteName: 'VigilAMC Blog',
    locale: 'en_IN',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'VigilAMC Blog | Fire Safety AMC, IS 2190 & Form B Guides',
    description:
      'Practical guides on IS 2190 maintenance, Form B compliance, and fire-safety AMC field operations.',
    creator: '@vigilamc',
  },
  robots: {
    index: true,
    follow: true,
  },
};

export default function BlogLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const requestHeaders = headers();
  const isBlogSubdomain = requestHeaders.get('x-blog-subdomain') === '1';
  const blogHomeHref = isBlogSubdomain ? '/' : '/blog';
  const rssHref = isBlogSubdomain ? '/rss.xml' : '/blog/rss.xml';

  return (
    <div className="public-liquid-glass blog-liquid-editorial min-h-screen flex flex-col bg-[#FFFDFB] text-[#1C1917] font-sans selection:bg-[#EA580C] selection:text-white w-full max-w-full overflow-x-clip">
      <a
        href="#blog-main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-[100] focus:px-4 focus:py-2 focus:bg-[#EA580C] focus:text-white focus:font-semibold focus:rounded-xl focus:shadow-xl"
      >
        Skip to articles
      </a>

      <BlogHeader blogHomeHref={blogHomeHref} rssHref={rssHref} />

      <main id="blog-main" tabIndex={-1} className="flex-1 w-full focus:outline-none">
        {children}
      </main>

      <BlogFooter blogHomeHref={blogHomeHref} rssHref={rssHref} />
    </div>
  );
}
