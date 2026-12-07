import { NextResponse } from 'next/server';
import { getAllPosts } from '@/lib/blog';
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
  const latestDate = posts[0]?.updatedAt || posts[0]?.publishedAt || '2026-11-28';

  const urls = [
    `  <url>
    <loc>${escapeXml(SITE_CONFIG.BLOG_URL)}</loc>
    <lastmod>${escapeXml(`${latestDate}T00:00:00.000Z`)}</lastmod>
    <changefreq>weekly</changefreq>
    <priority>1.0</priority>
  </url>`,
    ...posts.map((post) => {
      const imagePath = post.ogImage || post.coverImage;
      const absoluteImage = imagePath
        ? imagePath.startsWith('http')
          ? imagePath
          : `${SITE_CONFIG.SITE_URL}${imagePath}`
        : null;
      const imageXml = absoluteImage
        ? `
    <image:image>
      <image:loc>${escapeXml(absoluteImage)}</image:loc>
      <image:title>${escapeXml(post.coverImageAlt || post.title)}</image:title>
    </image:image>`
        : '';
      return `  <url>
    <loc>${escapeXml(`${SITE_CONFIG.BLOG_URL}/${post.slug}`)}</loc>
    <lastmod>${escapeXml(`${post.updatedAt || post.publishedAt}T00:00:00.000Z`)}</lastmod>
    <changefreq>monthly</changefreq>
    <priority>0.8</priority>${imageXml}
  </url>`;
    }),
  ];

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">
${urls.join('\n')}
</urlset>`;

  return new NextResponse(xml, {
    status: 200,
    headers: {
      'Content-Type': 'application/xml; charset=utf-8',
      'Cache-Control': 'public, max-age=3600, s-maxage=3600',
    },
  });
}
