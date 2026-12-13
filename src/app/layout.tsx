import type { Metadata } from "next";
import { Geist, Geist_Mono, Instrument_Serif } from "next/font/google";
import { ThemeProvider } from "@/components/ThemeProvider";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
  weight: ["400", "500", "600"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
  weight: ["400", "500", "600"],
});

const instrumentSerif = Instrument_Serif({
  variable: "--font-instrument-serif",
  subsets: ["latin"],
  weight: "400",
  style: ["normal", "italic"],
});

const SITE_URL = (
  process.env.NEXT_PUBLIC_SITE_URL || "https://rulefolio.pages.dev"
).replace(/\/+$/, "");

const DEFAULT_TITLE =
  "RuleFolio — Open-Source Browser-Local GST, Ledger & Spreadsheet Workbench";
const DEFAULT_DESCRIPTION =
  "Open-source (MIT) educational and research workbench: 11 deterministic GST, invoicing, TallyPrime-compatible XML, inventory, cash-calendar, and spreadsheet math utilities running 100% in your browser — zero backend, zero uploads, zero monetization.";

const STATIC_CSP_META =
  "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; worker-src 'self' blob:; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self';";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: DEFAULT_TITLE,
    template: "%s | RuleFolio",
  },
  description: DEFAULT_DESCRIPTION,
  keywords: [
    "RuleFolio",
    "browser-only GST invoice maker",
    "GST 2.0 invoice UPI QR",
    "NIC e-invoice INV-01 JSON",
    "offline GSTIN checksum validator",
    "GSTR-2B IMS purchase matcher",
    "TallyPrime compatible XML converter",
    "double-entry trial balance checker",
    "messy bank sheet cleaner",
    "FIFO FEFO stock calculator",
    "13-week cash calendar",
    "local spreadsheet health scanner",
  ],
  alternates: {
    canonical: "/",
  },
  openGraph: {
    type: "website",
    siteName: "RuleFolio",
    locale: "en_IN",
    alternateLocale: ["en_US"],
    url: "/",
    title: DEFAULT_TITLE,
    description: DEFAULT_DESCRIPTION,
    images: [
      {
        url: "/og-image.png",
        width: 1200,
        height: 630,
        alt: DEFAULT_TITLE,
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: DEFAULT_TITLE,
    description: DEFAULT_DESCRIPTION,
    images: ["/og-image.png"],
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-image-preview": "large",
      "max-snippet": -1,
    },
  },
};

const SOFTWARE_APPLICATION_JSON_LD = JSON.stringify({
  "@context": "https://schema.org",
  "@type": "SoftwareApplication",
  name: "RuleFolio",
  applicationCategory: "BusinessApplication",
  operatingSystem: "Web",
  url: SITE_URL,
  isAccessibleForFree: true,
  license: "https://opensource.org/licenses/MIT",
  codeRepository: "https://github.com/abhishm23/RuleFolio",
  description: DEFAULT_DESCRIPTION,
  offers: {
    "@type": "Offer",
    price: "0",
    priceCurrency: "INR",
  },
  featureList: [
    "GST 2.0 invoice and dynamic UPI QR maker (0/5/18/40% slabs, MRP reverse-tax, A4 and 80mm thermal print)",
    "Draft NIC e-Invoice (INV-01 v1.1) JSON builder with fail-closed validation",
    "Offline bulk GSTIN Mod-36 checksum and state decoder (up to 1,000 GSTINs)",
    "Pre-14th GSTR-2B and IMS purchase register matcher",
    "Double-entry trial balance checker and messy bank or Tally sheet cleaner",
    "TallyPrime-compatible XML voucher exporter and FIFO/FEFO inventory calculator",
    "Marketplace margin calculator, 13-week bill and cash calendar, and on-device spreadsheet health scanner",
  ],
});

const THEME_INIT_SCRIPT = `(function(){try{var t=localStorage.getItem('rulefolio_theme');var m=t==='light'?'light':'dark';document.documentElement.dataset.theme=m;if(m==='dark'){document.documentElement.classList.add('dark');}else{document.documentElement.classList.remove('dark');}}catch(e){}})();`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      data-theme="dark"
      suppressHydrationWarning
      className={`dark ${geistSans.variable} ${geistMono.variable} ${instrumentSerif.variable}`}
    >
      <head>
        {process.env.NODE_ENV === "production" ? (
          <meta httpEquiv="Content-Security-Policy" content={STATIC_CSP_META} />
        ) : null}
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: SOFTWARE_APPLICATION_JSON_LD }}
        />
      </head>
      <body className="min-h-screen bg-[var(--bg-canvas)] font-sans text-[var(--ink-primary)] antialiased">
        <ThemeProvider>{children}</ThemeProvider>
      </body>
    </html>
  );
}
