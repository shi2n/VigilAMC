import type { Metadata, Viewport } from "next";
import Script from "next/script";
// Google Fonts loaded reliably via CSS to eliminate CI build-time network fragility
import "./globals.css";
import { SiteLayout } from "@/components/SiteLayout";
import { SITE_CONFIG } from "@/lib/siteConfig";
import { Toaster } from "@/components/ui/sonner";

const sora = { variable: "font-sora" };

const inter = { variable: "font-inter" };

export const viewport: Viewport = {
  themeColor: "#C2410C",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export const metadata: Metadata = {
  metadataBase: new URL("https://vigilamc.com"),
  manifest: "/manifest.json",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "VigilAMC",
  },
  other: {
    "mobile-web-app-capable": "yes",
  },
  title: "VigilAMC | Fire Safety AMC & Compliance Software",
  description:
    "Manage fire safety Annual Maintenance Contracts, GPS & Asset Tag ID tracking, technician inspections, and NOC renewal alerts on one platform.",
  keywords: [
    "Fire Safety AMC Software India",
    "Fire NOC Compliance India",
    "Fire Safety Compliance Software",
    "Fire Safety AMC Software",
    "Fire Protection Maintenance",
    "Form-B Certification",
    "GPS Fire Inspection Tracking",
    "Extinguisher Inspection Tracking",
    "Hydrant Inspection Software",
    "NBC 2016 Fire Compliance",
    "IS 2190 Maintenance",
    "VigilAMC",
  ],
  authors: [{ name: SITE_CONFIG.FOUNDER_NAME, url: SITE_CONFIG.SITE_URL }],
  creator: SITE_CONFIG.COMPANY_NAME,
  publisher: SITE_CONFIG.COMPANY_NAME,
  alternates: {
    canonical: "/",
  },
  icons: {
    icon: [
      { url: "/favicon.svg?v=3", type: "image/svg+xml" },
      { url: "/favicon-16x16.png?v=3", sizes: "16x16", type: "image/png" },
      { url: "/favicon-32x32.png?v=3", sizes: "32x32", type: "image/png" },
      { url: "/favicon-48x48.png?v=3", sizes: "48x48", type: "image/png" },
      { url: "/icon-192x192.png?v=3", sizes: "192x192", type: "image/png" },
      { url: "/icon-512x512.png?v=3", sizes: "512x512", type: "image/png" },
      { url: "/favicon.ico?v=3", sizes: "any" },
    ],
    shortcut: "/favicon.ico?v=3",
    apple: "/brand/apple-touch-icon-180.png",
  },
  openGraph: {
    title: "VigilAMC - Fire Safety AMC & Compliance Software | India",
    description:
      "Never Miss a Fire Compliance Deadline Again. Track every extinguisher, pump and alarm with live GPS, photo proof, client signatures, and 1-tap compliance reports.",
    url: SITE_CONFIG.SITE_URL,
    siteName: SITE_CONFIG.COMPANY_NAME,
    locale: "en_IN",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "VigilAMC - Fire Safety AMC & Compliance Software | India",
    description:
      "Never Miss a Fire Compliance Deadline Again. Track every extinguisher, pump and alarm with live GPS, photo proof, client signatures, and 1-tap compliance reports.",
    creator: "@vigilamc",
  },
  robots: {
    index: true,
    follow: true,
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${sora.variable} ${inter.variable} scroll-smooth`}>
      <head>
        <Script id="recovery-redirect-guard" strategy="beforeInteractive">
          {`
            (function() {
              try {
                var path = window.location.pathname || '';
                var hash = window.location.hash || '';
                var search = window.location.search || '';
                var isRecovery =
                  hash.indexOf('type=recovery') !== -1 ||
                  search.indexOf('type=recovery') !== -1;
                if (isRecovery && path !== '/reset-password') {
                  window.location.replace('/reset-password' + search + hash);
                }
              } catch (e) {}
            })();
          `}
        </Script>
        {/* Google Tag Manager */}
        <Script id="google-tag-init" strategy="afterInteractive">
          {`
            window.dataLayer = window.dataLayer || [];
            window.dataLayer.push({ 'gtm.start': new Date().getTime(), event: 'gtm.js' });
            function gtag(){dataLayer.push(arguments);}
            gtag('js', new Date());
          `}
        </Script>
        <Script
          src={`https://www.googletagmanager.com/gtm.js?id=${SITE_CONFIG.GTM_ID}`}
          strategy="afterInteractive"
        />
      </head>
      <body className="antialiased bg-white text-[#1C1917] min-h-screen flex flex-col font-sans selection:bg-[#EA580C] selection:text-white">
        <noscript>
          <iframe
            src={`https://www.googletagmanager.com/ns.html?id=${SITE_CONFIG.GTM_ID}`}
            height="0"
            width="0"
            style={{ display: "none", visibility: "hidden" }}
          />
        </noscript>
        <SiteLayout>{children}</SiteLayout>
        <Toaster />
      </body>
    </html>
  );
}
