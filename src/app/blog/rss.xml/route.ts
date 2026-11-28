import { NextResponse } from 'next/server';
import { getAllPosts } from '@/lib/blog';
import { toDbDate } from '@/lib/dates';
import { SITE_CONFIG } from '@/lib/siteConfig';

export const dynamic = 'force-dynamic';

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export async function GET() {
  const posts = getAllPosts();

  const items = posts
    .map((post) => {
      const link = `${SITE_CONFIG.BLOG_URL}/${post.slug}`;
      const pubDate = toDbDate(post.publishedAt)?.toUTCString() || '';
      return `    <item>
      <title>${escapeXml(post.title)}</title>
      <link>${escapeXml(link)}</link>
      <guid isPermaLink="true">${escapeXml(link)}</guid>
      <description>${escapeXml(post.excerpt)}</description>
      <category>${escapeXml(post.category)}</category>
      ${pubDate ? `<pubDate>${escapeXml(pubDate)}</pubDate>` : ''}
    </item>`;
    })
    .join('\n');

  const rss = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>VigilAMC Blog</title>
    <link>${escapeXml(SITE_CONFIG.BLOG_URL)}</link>
    <description>Practical guides on IS 2190 maintenance, Form B compliance, and fire-safety AMC operations across India.</description>
    <language>en-in</language>
    <atom:link href="${escapeXml(`${SITE_CONFIG.BLOG_URL}/rss.xml`)}" rel="self" type="application/rss+xml" />
${items}
  </channel>
</rss>`;

  return new NextResponse(rss, {
    status: 200,
    headers: {
      'Content-Type': 'application/rss+xml; charset=utf-8',
      'Cache-Control': 'public, max-age=3600, s-maxage=3600',
    },
  });
}
