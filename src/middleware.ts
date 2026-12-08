import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

const MAIN_ORIGIN = 'https://vigilamc.com';
const BLOG_ORIGIN = 'https://blog.vigilamc.com';

/**
 * Main-site top-level routes that belong exclusively on vigilamc.com.
 * If visited on blog.vigilamc.com (for example via a typed URL or old link),
 * redirect cleanly to https://vigilamc.com<path>.
 */
const MAIN_SITE_PREFIXES = [
  '/about',
  '/admin',
  '/agency-onboarding',
  '/amc',
  '/assets',
  '/auth',
  '/buildings',
  '/certificates',
  '/contact',
  '/cookies',
  '/customers',
  '/dashboard',
  '/demo',
  '/features',
  '/founder',
  '/help',
  '/how-it-works',
  '/login',
  '/portal',
  '/pricing',
  '/privacy',
  '/products',
  '/report',
  '/reset-password',
  '/sample-report',
  '/security',
  '/super-admin',
  '/technician',
  '/technician-app',
  '/terms',
  '/tools',
  '/verify',
];

function isMainSitePath(pathname: string): boolean {
  return MAIN_SITE_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );
}

/**
 * Shared system/static paths that should pass through without blog rewriting
 * on the blog subdomain. Excludes /sitemap.xml, /robots.txt, /rss.xml, /feed.xml
 * so blog.vigilamc.com can serve its own SEO metadata files.
 */
function isBlogPassThroughAsset(pathname: string): boolean {
  if (
    pathname === '/api' ||
    pathname.startsWith('/api/') ||
    pathname.startsWith('/_next/') ||
    pathname === '/sw.js' ||
    pathname === '/sw-field-v2.js' ||
    pathname.startsWith('/sw-') ||
    pathname === '/manifest.json' ||
    pathname === '/icon.svg' ||
    pathname === '/llms.txt'
  ) {
    return true;
  }

  if (/\.(png|jpg|jpeg|webp|svg|ico|css|js|woff|woff2|json)$/i.test(pathname)) {
    return true;
  }

  return false;
}

/**
 * Hard-exempted paths on the vercel.app host:
 * The live Android app origin (package com.vigilamc) hosts sessions, offline outbox,
 * and service worker caches on https://vigilamc.vercel.app.
 * These paths must NEVER redirect on vercel.app.
 */
function isExemptPath(pathname: string): boolean {
  // 1. Android field app & technician flow
  if (pathname === '/technician' || pathname.startsWith('/technician/')) {
    return true;
  }

  // 2. All API routes (app backend, auth, technician endpoints)
  if (pathname === '/api' || pathname.startsWith('/api/')) {
    return true;
  }

  // 3. Next.js internal paths & core PWA / service worker assets
  if (
    pathname.startsWith('/_next/') ||
    pathname === '/sw.js' ||
    pathname === '/sw-field-v2.js' ||
    pathname.startsWith('/sw-') ||
    pathname === '/manifest.json' ||
    pathname === '/icon.svg' ||
    pathname === '/robots.txt' ||
    pathname === '/sitemap.xml' ||
    pathname === '/llms.txt'
  ) {
    return true;
  }

  // 4. Static assets (images, fonts, stylesheets, scripts, icons, manifests)
  if (/\.(png|jpg|jpeg|webp|svg|ico|css|js|woff|woff2|txt|xml|json)$/i.test(pathname)) {
    return true;
  }

  return false;
}

function stripBlogPrefix(pathname: string): string {
  if (pathname === '/blog' || pathname === '/blog/') {
    return '/';
  }
  if (pathname.startsWith('/blog/')) {
    return pathname.slice('/blog'.length) || '/';
  }
  return pathname;
}

export function middleware(request: NextRequest) {
  const host = (request.headers.get('host') || '').toLowerCase();
  const hostname = host.split(':')[0];
  const { pathname, search } = request.nextUrl;

  const isBlogHost =
    hostname === 'blog.vigilamc.com' || hostname === 'blog.localhost';

  // 1. Blog subdomain routing (blog.vigilamc.com and local blog.localhost)
  if (isBlogHost) {
    if (isBlogPassThroughAsset(pathname)) {
      return NextResponse.next();
    }

    // Blog-specific SEO & feed endpoints
    if (pathname === '/sitemap.xml') {
      const url = request.nextUrl.clone();
      url.pathname = '/blog/sitemap.xml';
      return NextResponse.rewrite(url);
    }

    if (pathname === '/robots.txt') {
      const url = request.nextUrl.clone();
      url.pathname = '/blog/robots.txt';
      return NextResponse.rewrite(url);
    }

    if (pathname === '/rss.xml' || pathname === '/feed.xml') {
      const url = request.nextUrl.clone();
      url.pathname = '/blog/rss.xml';
      return NextResponse.rewrite(url);
    }

    // Strip redundant /blog prefix on the blog subdomain (blog.vigilamc.com/blog/x -> blog.vigilamc.com/x)
    if (pathname === '/blog' || pathname.startsWith('/blog/')) {
      const cleanPath = stripBlogPrefix(pathname);
      const targetOrigin =
        hostname === 'blog.localhost' ? request.nextUrl.origin : BLOG_ORIGIN;
      const destination = new URL(`${targetOrigin}${cleanPath}${search}`);
      const response = NextResponse.redirect(destination, 308);
      response.headers.set('Cache-Control', 'public, max-age=0, must-revalidate');
      return response;
    }

    // Redirect main-site app/marketing routes back to apex vigilamc.com
    if (hostname === 'blog.vigilamc.com' && isMainSitePath(pathname)) {
      const destination = new URL(`${MAIN_ORIGIN}${pathname}${search}`);
      const response = NextResponse.redirect(destination, 308);
      response.headers.set('Cache-Control', 'public, max-age=0, must-revalidate');
      return response;
    }

    // Rewrite clean blog paths (/ and /<slug>) internally to /blog and /blog/<slug>
    const url = request.nextUrl.clone();
    url.pathname = pathname === '/' ? '/blog' : `/blog${pathname}`;

    const requestHeaders = new Headers(request.headers);
    requestHeaders.set('x-blog-subdomain', '1');

    return NextResponse.rewrite(url, {
      request: {
        headers: requestHeaders,
      },
    });
  }

  // 2. Localhost / local IP pass-through for development and testing
  if (hostname === 'localhost' || hostname === '127.0.0.1' || hostname.endsWith('.local')) {
    return NextResponse.next();
  }

  // 3. On vercel.app host: protect Android app origin + PWA + APIs.
  //    Redirect /blog* straight to https://blog.vigilamc.com, and all other
  //    non-exempt marketing pages to apex https://vigilamc.com<same-path>.
  if (hostname.endsWith('vercel.app')) {
    if (isExemptPath(pathname)) {
      return NextResponse.next();
    }

    if (pathname === '/blog' || pathname.startsWith('/blog/')) {
      const cleanPath = stripBlogPrefix(pathname);
      const destination = new URL(`${BLOG_ORIGIN}${cleanPath}${search}`);
      const response = NextResponse.redirect(destination, 308);
      response.headers.set('Cache-Control', 'public, max-age=0, must-revalidate');
      return response;
    }

    const destination = new URL(`${MAIN_ORIGIN}${pathname}${search}`);
    const response = NextResponse.redirect(destination, 308);
    response.headers.set('Cache-Control', 'public, max-age=0, must-revalidate');
    return response;
  }

  // 4. Apex vigilamc.com and www.vigilamc.com:
  //    Redirect /blog and /blog/* to canonical https://blog.vigilamc.com/*
  //    to avoid duplicate SEO indexing across apex and subdomain.
  if (pathname === '/blog' || pathname.startsWith('/blog/')) {
    const cleanPath = stripBlogPrefix(pathname);
    const destination = new URL(`${BLOG_ORIGIN}${cleanPath}${search}`);
    const response = NextResponse.redirect(destination, 308);
    response.headers.set('Cache-Control', 'public, max-age=0, must-revalidate');
    return response;
  }

  // Platform-level (Vercel -> Settings -> Domains) remains the single source of truth
  // for canonical apex routing (www.vigilamc.com -> vigilamc.com).
  return NextResponse.next();
}

export const config = {
  matcher: [
    /*
     * Match all request paths except _next/static, _next/image, and favicon.ico.
     * Hard-exempted files like /sw.js, /manifest.json, /api/*, /technician/*
     * are matched and explicitly preserved by isExemptPath.
     */
    '/((?!_next/static|_next/image|favicon.ico).*)',
  ],
};
