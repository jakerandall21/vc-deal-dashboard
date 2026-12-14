import type { Metadata } from "next";
import { Inter, Source_Serif_4 } from "next/font/google";
import "../styles/tokens.css";
import "./globals.css";
import { DataProvider } from "@/components/shell/DataProvider";
import { SiteHeader } from "@/components/shell/SiteHeader";
import { SiteFooter } from "@/components/shell/SiteFooter";
import { DataStatus } from "@/components/shell/DataStatus";
import { THEME_SCRIPT } from "@/components/shell/ThemeControl";
import s from "@/components/shell/shell.module.css";

const inter = Inter({ variable: "--font-inter", subsets: ["latin"], display: "swap" });
const serif = Source_Serif_4({ variable: "--font-serif4", subsets: ["latin"], display: "swap" });

export const metadata: Metadata = {
  title: { default: "Venture deal activity", template: "%s | Venture deal activity" },
  description: "Private dashboard of global VC deal activity, sourced from PitchBook.",
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${inter.variable} ${serif.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body>
        <a className="skip-link" href="#main">
          Skip to main content
        </a>
        <DataProvider>
          <SiteHeader />
          <DataStatus />
          <main id="main" tabIndex={-1} className={`${s.frame} ${s.main}`}>
            {children}
          </main>
          <SiteFooter />
        </DataProvider>
      </body>
    </html>
  );
}
