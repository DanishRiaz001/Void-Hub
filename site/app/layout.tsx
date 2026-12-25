import type { Metadata, Viewport } from "next";
import { Archivo, Geist } from "next/font/google";
import { Drawers, Header, type Thumb } from "@/components/Chrome";
import { EnquiryProvider } from "@/components/Enquiry";
import { Footer } from "@/components/Blocks";
import { Ph } from "@/components/Ph";
import { SITE, siteUrl } from "@/content/site";
import { getCatalogue } from "@/lib/catalogue";
import "./globals.css";

const archivo = Archivo({ subsets: ["latin"], axes: ["wdth"], variable: "--font-archivo", display: "swap" });
const geist = Geist({ subsets: ["latin"], variable: "--font-geist", display: "swap" });

const DESCRIPTION = "Private label hoodies, tracksuits, teamwear, socks, motorbike suits and medical tools, made in Pakistan for boutiques and brands in North America, the UK and Scandinavia.";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl()),
  title: { default: "VOID SUPPLY CO. | Private label clothing made in Pakistan", template: "%s | VOID SUPPLY CO." },
  description: DESCRIPTION,
  applicationName: "VOID SUPPLY CO.",
  openGraph: { type: "website", siteName: "VOID SUPPLY CO.", locale: "en_GB", description: DESCRIPTION },
  alternates: { canonical: "/" },
  // Keep search engines out until the placeholders are filled in.
  robots: SITE.ready ? { index: true, follow: true } : { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#0c0c0d" },
  ],
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const { products } = await getCatalogue();
  const thumbs: Record<string, Thumb> = Object.fromEntries(
    products.map((p) => [p.slug, { drawing: p.drawing, colour: p.colours[0], photo: p.photos[0] ?? null }]),
  );
  return (
    <html lang="en" className={`${archivo.variable} ${geist.variable}`}>
      <body>
        <a className="skip" href="#main">Skip to content</a>
        {!SITE.ready && (
          <div className="proto">Preview. Boxes like <Ph>this</Ph> mark details still to add. Drawings stand in for photos. Search engines are kept out until launch.</div>
        )}
        <EnquiryProvider>
          <Header />
          <main id="main" tabIndex={-1}>{children}</main>
          <Footer />
          <Drawers thumbs={thumbs} />
        </EnquiryProvider>
      </body>
    </html>
  );
}
