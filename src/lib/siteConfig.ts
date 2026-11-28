/**
 * Centralized VigilAMC Brand, Contact, and URL Configuration
 * Single source of truth for domains, phone numbers, emails, and direct WhatsApp links.
 */

export const SITE_URL =
  process.env.NEXT_PUBLIC_SITE_URL &&
  !process.env.NEXT_PUBLIC_SITE_URL.includes('vercel.app')
    ? process.env.NEXT_PUBLIC_SITE_URL
    : 'https://vigilamc.com';

export const BLOG_URL =
  process.env.NEXT_PUBLIC_BLOG_URL &&
  !process.env.NEXT_PUBLIC_BLOG_URL.includes('vercel.app')
    ? process.env.NEXT_PUBLIC_BLOG_URL
    : 'https://blog.vigilamc.com';

/**
 * Resolves base URL for generated links & magic links.
 * Defaults to canonical SITE_URL (https://vigilamc.com).
 * If a request is provided, inspects origin / host headers:
 * if the request originates from an active staging / alternate host
 * (such as vigilamc.vercel.app during migration or localhost during testing),
 * it preserves that host so direct links and testing workflows remain intact.
 */
export function getBaseUrl(request?: Request): string {
  if (request) {
    const originHeader = request.headers.get('origin');
    if (originHeader) {
      try {
        const u = new URL(originHeader);
        if (u.hostname === 'localhost' || u.hostname.endsWith('.vercel.app')) {
          return originHeader;
        }
      } catch {}
    }
    const hostHeader =
      request.headers.get('x-forwarded-host') || request.headers.get('host');
    if (hostHeader) {
      const proto = request.headers.get('x-forwarded-proto') || 'https';
      if (hostHeader.includes('localhost') || hostHeader.includes('.vercel.app')) {
        return `${proto}://${hostHeader}`;
      }
    }
  }
  return SITE_URL;
}

export const SITE_CONFIG = {
  SITE_URL,
  BLOG_URL,
  GOOGLE_PLAY_URL:
    'https://play.google.com/store/apps/details?id=com.vigilamc',
  APP_STORE_URL: '#',
  APP_STORE_STATUS: 'Coming Soon',
  CONTACT_EMAIL: process.env.NEXT_PUBLIC_CONTACT_EMAIL || 'vigilamc@gmail.com',
  SUPPORT_EMAIL: 'support@vigilamc.com',
  SALES_EMAIL: 'sales@vigilamc.com',
  FOUNDER_EMAIL: 'founder@vigilamc.com',
  COFOUNDER_EMAIL: 'co-founder@vigilamc.com',
  PRIMARY_GMAIL: 'vigilamc@gmail.com',
  EMAILS: {
    support: 'support@vigilamc.com',
    sales: 'sales@vigilamc.com',
    founder: 'founder@vigilamc.com',
    cofounder: 'co-founder@vigilamc.com',
    general: 'vigilamc@gmail.com',
  },
  GTM_ID: process.env.NEXT_PUBLIC_GTM_ID || 'GTM-PM6K363Q',
  FOUNDER_NAME: 'Shaizan',
  FOUNDER_TITLE: 'Founder, VigilAMC',
  FOUNDER_CITY: 'New Delhi, India',
  PHONE_DISPLAY: '+91 83838 90483',
  PHONE_TEL: 'tel:+918383890483',
  SALES_PHONE_DISPLAY: '+91 70425 83193',
  SALES_PHONE_TEL: 'tel:+917042583193',
  WHATSAPP_NUMBER: '918383890483',
  WHATSAPP_URL:
    'https://wa.me/918383890483?text=Hi%20Shaizan%2C%20I%20run%20a%20Fire%20Safety%20AMC%20agency%20and%20want%20to%20see%20a%20quick%20demo%20of%20VigilAMC.',
  COMPANY_NAME: 'VigilAMC',
  LEGAL_NAME: 'VigilAMC Technologies',
  ADDRESS_DISPLAY: 'New Delhi 110092, India',
  LICENSE_DEMO: 'Not Provided (Agency Credential Verification Required)',
  SOCIAL: {
    LINKEDIN: 'https://www.linkedin.com/company/vigilamc/',
    INSTAGRAM: 'https://www.instagram.com/vigilamc',
    TWITTER: 'https://x.com/vigilamc',
    YOUTUBE: 'https://www.youtube.com/@vigilamc',
  },
} as const;

export default SITE_CONFIG;
