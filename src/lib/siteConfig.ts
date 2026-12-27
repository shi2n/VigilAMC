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

const TRUSTED_PROD_HOSTS = new Set([
  'vigilamc.com',
  'www.vigilamc.com',
  'vigilamc.vercel.app',
]);

const TRUSTED_DEV_HOSTS = new Set([
  'localhost:3000',
  '127.0.0.1:3000',
  'localhost',
  '127.0.0.1',
]);

/**
 * Resolves base URL for generated links & magic links against a strict host allowlist.
 * Defaults to canonical SITE_URL (https://vigilamc.com).
 * Never trusts arbitrary *.vercel.app subdomains or raw Host/Origin headers.
 */
export function getBaseUrl(request?: Request): string {
  const isDev = process.env.NODE_ENV !== 'production';
  if (request) {
    const originHeader = request.headers.get('origin');
    if (originHeader) {
      try {
        const u = new URL(originHeader);
        const host = u.host.toLowerCase();
        if (u.protocol === 'https:' && TRUSTED_PROD_HOSTS.has(host)) {
          return `https://${host}`;
        }
        if (isDev && (u.protocol === 'http:' || u.protocol === 'https:') && TRUSTED_DEV_HOSTS.has(host)) {
          return `${u.protocol}//${host}`;
        }
      } catch {}
    }
    const rawHost =
      request.headers.get('x-forwarded-host') || request.headers.get('host');
    if (rawHost) {
      const host = rawHost.split(',')[0].trim().toLowerCase();
      if (TRUSTED_PROD_HOSTS.has(host)) {
        return `https://${host}`;
      }
      if (isDev && TRUSTED_DEV_HOSTS.has(host)) {
        const rawProto = (request.headers.get('x-forwarded-proto') || 'http').split(',')[0].trim().toLowerCase();
        const proto = rawProto === 'https' ? 'https' : 'http';
        return `${proto}://${host}`;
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
  APP_STORE_URL: 'https://apps.apple.com/in/app/vigilamc/id6830526679',
  APP_STORE_STATUS: 'Live',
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
  PHONE_DISPLAY: '+91 70425 83193',
  PHONE_TEL: 'tel:+917042583193',
  SECONDARY_PHONE_DISPLAY: '+91 83838 90483',
  SECONDARY_PHONE_TEL: 'tel:+918383890483',
  SALES_PHONE_DISPLAY: '+91 70425 83193',
  SALES_PHONE_TEL: 'tel:+917042583193',
  WHATSAPP_NUMBER: '917042583193',
  WHATSAPP_URL:
    'https://wa.me/917042583193?text=Hi%20Shaizan%2C%20I%20run%20a%20Fire%20Safety%20AMC%20agency%20and%20want%20to%20see%20a%20quick%20demo%20of%20VigilAMC.',
  COMPANY_NAME: 'VigilAMC',
  LEGAL_NAME: 'VigilAMC Technologies',
  ADDRESS_DISPLAY: 'New Delhi 110092, India',
  LICENSE_DEMO: 'DL/FIRE/LIC/SAMPLE (Sample License)',
  SOCIAL: {
    LINKEDIN: 'https://www.linkedin.com/company/vigilamc/',
    INSTAGRAM: 'https://www.instagram.com/vigilamc',
    TWITTER: 'https://x.com/vigilamc',
    YOUTUBE: 'https://www.youtube.com/@vigilamc',
  },
} as const;

export default SITE_CONFIG;
