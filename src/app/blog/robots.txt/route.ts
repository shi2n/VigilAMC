import { NextResponse } from 'next/server';
import { SITE_CONFIG } from '@/lib/siteConfig';

export async function GET() {
  const body = `User-agent: *
Allow: /

Sitemap: ${SITE_CONFIG.BLOG_URL}/sitemap.xml
`;

  return new NextResponse(body, {
    status: 200,
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'public, max-age=3600, s-maxage=3600',
    },
  });
}
