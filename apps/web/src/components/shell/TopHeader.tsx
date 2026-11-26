"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import {
  BarChart3,
  Globe,
  Moon,
  Sun,
  TrendingUp,
  UserMinus,
  Building2,
  LayoutDashboard,
} from "lucide-react";
import { useThemeLocale } from "@/features/filters/theme-locale-context";
import { useGlobalFilters } from "@/features/filters/filter-context";
import { biApi } from "@/services/api-client";

export function TopHeader() {
  const pathname = usePathname();
  const { theme, locale, t, toggleTheme, toggleLocale } = useThemeLocale();
  const { queryString } = useGlobalFilters();

  const { data: filterMeta } = useQuery({
    queryKey: ["filters-options"],
    queryFn: ({ signal }) => biApi.getFilterOptions(signal),
    staleTime: 5 * 60_000,
  });

  const tabs = [
    { href: "/", label: t.nav.overview, icon: LayoutDashboard },
    { href: "/revenue", label: t.nav.revenue, icon: TrendingUp },
    { href: "/churn", label: t.nav.churn, icon: UserMinus },
    { href: "/accounts", label: t.nav.accounts, icon: Building2 },
  ];

  const formattedRefresh = filterMeta?.last_refreshed_at
    ? new Date(filterMeta.last_refreshed_at).toLocaleDateString(
        locale === "ar" ? "ar-EG" : "en-US",
        { year: "numeric", month: "short", day: "numeric" }
      )
    : "—";

  return (
    <header
      data-role="top-nav"
      className="sticky top-0 z-40 h-header w-full border-b border-border bg-surface/95 backdrop-blur supports-[backdrop-filter]:bg-surface/85"
    >
      <div className="mx-auto flex h-full max-w-[1440px] items-center justify-between gap-4 px-4 sm:px-6">
        {/* Brand Wordmark */}
        <div className="flex items-center gap-3 shrink-0">
          <div className="flex h-8 w-8 items-center justify-center rounded-md bg-action text-action-foreground">
            <BarChart3 className="h-4 w-4" />
          </div>
          <div className="leading-tight">
            <div className="font-display text-sm font-bold tracking-tight text-ink-primary">
              {t.brand}
            </div>
            <div className="hidden text-[11px] text-ink-secondary sm:block">
              {t.brandSub}
            </div>
          </div>
        </div>

        {/* 4 Executive Screen Tabs (preserving active URL query string) */}
        <nav
          aria-label="Primary Navigation"
          className="flex items-center gap-1 overflow-x-auto py-1"
        >
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const isActive =
              tab.href === "/" ? pathname === "/" : pathname.startsWith(tab.href);
            const fullHref = queryString ? `${tab.href}?${queryString}` : tab.href;

            return (
              <Link
                key={tab.href}
                href={fullHref}
                className={`flex items-center gap-1.5 whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                  isActive
                    ? "bg-action text-action-foreground"
                    : "text-ink-secondary hover:bg-subtle hover:text-ink-primary"
                }`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" />
                <span>{tab.label}</span>
              </Link>
            );
          })}
        </nav>

        {/* Freshness Stamp + Language + Theme Toggle */}
        <div className="flex items-center gap-2 shrink-0">
          <div className="hidden items-center gap-1.5 rounded-md border border-border bg-subtle/60 px-2.5 py-1 text-[11px] text-ink-secondary xl:flex">
            <span className="h-1.5 w-1.5 rounded-full bg-semantic-positive" />
            <span>{t.lastUpdated}:</span>
            <span className="font-mono-date font-medium text-ink-primary">
              {formattedRefresh}
            </span>
          </div>

          <button
            type="button"
            onClick={toggleLocale}
            aria-label="Switch Language"
            className="flex h-8 items-center gap-1 rounded-md border border-border bg-surface px-2.5 text-xs font-medium text-ink-primary transition-colors hover:bg-subtle"
          >
            <Globe className="h-3.5 w-3.5 text-ink-secondary" />
            <span className="font-mono uppercase">{locale === "ar" ? "EN" : "AR"}</span>
          </button>

          <button
            type="button"
            data-role="theme-toggle"
            onClick={toggleTheme}
            aria-label="Toggle Theme"
            className="flex h-8 w-8 items-center justify-center rounded-md border border-border bg-surface text-ink-primary transition-colors hover:bg-subtle"
          >
            {theme === "light" ? (
              <Moon className="h-4 w-4" />
            ) : (
              <Sun className="h-4 w-4" />
            )}
          </button>
        </div>
      </div>
    </header>
  );
}
