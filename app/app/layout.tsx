import type { Metadata } from "next";
import { Schibsted_Grotesk } from "next/font/google";
import "./globals.css";

const schibsted = Schibsted_Grotesk({ subsets: ["latin", "latin-ext"], variable: "--font-schibsted" });

export const metadata: Metadata = {
  title: { default: "VOID HUB", template: "%s | VOID HUB" },
  description: "Find buyers, send approved messages and track orders.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={schibsted.variable}>
      <body className="font-sans">{children}</body>
    </html>
  );
}
