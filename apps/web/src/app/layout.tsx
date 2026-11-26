import type { Metadata } from "next";
import {
  DM_Sans,
  IBM_Plex_Sans_Arabic,
  Inter,
  JetBrains_Mono,
} from "next/font/google";
import "./globals.css";
import { Providers } from "@/components/shell/Providers";
import { TopHeader } from "@/components/shell/TopHeader";
import { GlobalFilterBar } from "@/components/shell/GlobalFilterBar";

const ibmPlexArabic = IBM_Plex_Sans_Arabic({
  subsets: ["arabic", "latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-arabic",
  display: "swap",
});

const dmSans = DM_Sans({
  subsets: ["latin"],
  weight: ["500", "600", "700"],
  variable: "--font-display",
  display: "swap",
});

const inter = Inter({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-sans",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: "NovaCloud BI — Executive Intelligence Dashboard",
  description:
    "Executive B2B SaaS BI Dashboard: Revenue, Gross Margin, Churn, NRR, and Target Attainment.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="ar"
      dir="rtl"
      data-theme="light"
      suppressHydrationWarning
      className={`${ibmPlexArabic.variable} ${dmSans.variable} ${inter.variable} ${jetbrainsMono.variable}`}
    >
      <body className="min-h-screen bg-canvas text-ink-primary antialiased">
        <Providers>
          <TopHeader />
          <GlobalFilterBar />
          <main className="mx-auto max-w-[1440px] px-4 py-5 sm:px-6">
            {children}
          </main>
        </Providers>
      </body>
    </html>
  );
}
