import type { Metadata } from "next";
import {
  IBM_Plex_Sans_Arabic,
  JetBrains_Mono,
  Plus_Jakarta_Sans,
} from "next/font/google";
import "./globals.css";
import { Providers } from "@/components/shell/Providers";
import { SidebarShell } from "@/components/shell/SidebarShell";
import { GlobalFilterBar } from "@/components/shell/GlobalFilterBar";

const ibmPlexArabic = IBM_Plex_Sans_Arabic({
  subsets: ["arabic", "latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-arabic",
  display: "swap",
});

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["500", "600", "700", "800"],
  variable: "--font-display",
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
      data-theme="dark"
      suppressHydrationWarning
      className={`dark ${ibmPlexArabic.variable} ${plusJakarta.variable} ${jetbrainsMono.variable}`}
    >
      <body className="min-h-screen bg-canvas text-ink-primary antialiased">
        <Providers>
          <SidebarShell>
            <GlobalFilterBar />
            <main>{children}</main>
          </SidebarShell>
        </Providers>
      </body>
    </html>
  );
}
