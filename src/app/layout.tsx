import type { Metadata } from "next";
import localFont from "next/font/local";
import "./globals.css";
import { Suspense } from "react";
import { CartProvider } from "@/components/cart/CartProvider";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { MobileBottomNav } from "@/components/MobileBottomNav";
import { WishlistAuthSync } from "@/components/wishlist/WishlistAuthSync";
import { TagManager, TagManagerNoScript } from "@/components/analytics/TagManager";
import { RouteChangeTracker } from "@/components/analytics/RouteChangeTracker";
import { ConsentBanner } from "@/components/analytics/ConsentBanner";
import { CONSENT_BOOTSTRAP_SCRIPT } from "@/lib/analytics";
import { AGE_BOOTSTRAP_SCRIPT } from "@/lib/age-gate";
import { PwaSetup } from "@/components/pwa/PwaSetup";
import { SalePopup } from "@/components/sale/SalePopup";

// Self-hosted (the same latin files Google Fonts served, SIL OFL, licences in
// ./fonts). next/font/google fetched them during `next build` and Google
// sometimes answers with /l/font?kit=… URLs Turbopack can't read
// (vercel/next.js#99114), which fails Coolify deploys at random.
const playfair = localFont({
  variable: "--font-playfair",
  src: [
    { path: "./fonts/playfair-display-latin-400.woff2", weight: "400", style: "normal" },
    { path: "./fonts/playfair-display-latin-400-italic.woff2", weight: "400", style: "italic" },
  ],
  display: "swap",
  adjustFontFallback: "Times New Roman",
});

// One variable file covers every weight the shop uses.
const dmSans = localFont({
  variable: "--font-dm-sans",
  src: [{ path: "./fonts/dm-sans-latin.woff2", weight: "400 700", style: "normal" }],
  display: "swap",
});

const SITE_URL = "https://dollupboutique.com";
const SITE_DESCRIPTION =
  "Doll Up Boutique is a Mauritius fashion boutique for dresses, lingerie, beachwear and accessories, delivered island-wide with payment on delivery (cash or Juice).";
const DEFAULT_OG_IMAGE = "/og-default.jpg";
const ALLOW_INDEXING = process.env.ALLOW_INDEXING === "true";
// Cloudflare Web Analytics (Doll Up's own Cloudflare account): cookieless visit
// counts read by the admin's traffic report. The token is public by design.
// It follows in-app page changes on its own (History/Navigation API).
const CF_BEACON = JSON.stringify({ token: "4aea6d96d3db4ed2a4169d47befcb47e" });

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: "Doll Up Boutique",
    template: "%s · Doll Up Boutique",
  },
  description: SITE_DESCRIPTION,
  // iPhone "Add to Home Screen": open full-screen, labelled "Doll Up".
  appleWebApp: {
    capable: true,
    title: "Doll Up",
    statusBarStyle: "default",
  },
  openGraph: {
    type: "website",
    siteName: "Doll Up Boutique",
    title: "Doll Up Boutique",
    description: SITE_DESCRIPTION,
    url: SITE_URL,
    locale: "en_MU",
    images: [
      {
        url: DEFAULT_OG_IMAGE,
        width: 1200,
        height: 630,
        alt: "Doll Up Boutique Mauritius fashion boutique",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "Doll Up Boutique",
    description: SITE_DESCRIPTION,
    images: [DEFAULT_OG_IMAGE],
  },
  ...(ALLOW_INDEXING
    ? {}
    : {
        // Pre-launch: keep global noindex until the apex domain move is complete.
        robots: { index: false, follow: false, nocache: true },
      }),
};

const organizationJsonLd = {
  "@context": "https://schema.org",
  "@type": "Organization",
  name: "Doll Up Boutique",
  url: SITE_URL,
  logo: `${SITE_URL}/logo.png`,
  currenciesAccepted: "MUR",
  sameAs: [
    "https://www.instagram.com/dollupboutique/",
    "https://www.facebook.com/dollupboutique/",
    "https://www.tiktok.com/@dollupboutique",
  ],
  address: {
    "@type": "PostalAddress",
    addressCountry: "MU",
    addressLocality: "Mauritius",
  },
  contactPoint: {
    "@type": "ContactPoint",
    contactType: "customer support",
    email: "hello@dollupboutique.com",
    availableLanguage: ["en", "fr"],
    areaServed: "MU",
  },
};

const websiteJsonLd = {
  "@context": "https://schema.org",
  "@type": "WebSite",
  name: "Doll Up Boutique",
  url: SITE_URL,
  potentialAction: {
    "@type": "SearchAction",
    target: `${SITE_URL}/shop?q={search_term_string}`,
    "query-input": "required name=search_term_string",
  },
};

function jsonLd(data: unknown) {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  // The (preorder) route group sets `data-storefront="preorder"` on its own
  // wrapper and the CSS in globals.css then hides Header/Footer/MobileBottomNav
  // via :has(). This avoids opting the apex pages out of static rendering
  // (which a headers()-based host check at the root would do, killing our
  // LCP gains from the May 22 perf pushes).
  return (
    <html
      lang="en-MU"
      data-scroll-behavior="smooth"
      suppressHydrationWarning
      className={`${playfair.variable} ${dmSans.variable} h-full antialiased`}
    >
      <head>
        <link rel="preconnect" href="https://api.dollupboutique.com" crossOrigin="" />
        <link rel="preconnect" href="https://cdn.dollupboutique.com" crossOrigin="" />
        <script
          id="dub-consent-bootstrap"
          dangerouslySetInnerHTML={{ __html: CONSENT_BOOTSTRAP_SCRIPT }}
        />
        <script
          id="dub-age-bootstrap"
          dangerouslySetInnerHTML={{ __html: AGE_BOOTSTRAP_SCRIPT }}
        />
        <TagManager />
        <script
          defer
          src="https://static.cloudflareinsights.com/beacon.min.js"
          data-cf-beacon={CF_BEACON}
        />
      </head>
      <body className="min-h-full flex flex-col">
        <TagManagerNoScript />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: jsonLd(organizationJsonLd) }}
        />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: jsonLd(websiteJsonLd) }}
        />
        <a href="#site-content" className="skip-to-content">
          Skip to content
        </a>
        <CartProvider>
          <WishlistAuthSync />
          <Header />
          {/* No bottom padding here: MobileBottomNav is sticky and sits after the
              footer, so padding only opened a blank strip above the footer. */}
          <main id="site-content" className="flex-1">
            {children}
          </main>
          <Footer />
          <MobileBottomNav />
        </CartProvider>
        <Suspense fallback={null}>
          <RouteChangeTracker />
        </Suspense>
        <ConsentBanner />
        <Suspense fallback={null}>
          <SalePopup />
        </Suspense>
        <PwaSetup />
      </body>
    </html>
  );
}
