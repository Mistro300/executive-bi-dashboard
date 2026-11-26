"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { useThemeLocale } from "@/features/filters/theme-locale-context";
import { useGlobalFilters } from "@/features/filters/filter-context";
import { biApi } from "@/services/api-client";
import {
  NovaCloudLogo,
  SolarIcon,
  type SolarIconName,
} from "@/components/icons/SolarIcon";
import { SettingsModal } from "./SettingsModal";

export function SidebarShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { locale, t } = useThemeLocale();
  const { queryString } = useGlobalFilters();
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const { data: filterMeta } = useQuery({
    queryKey: ["filters-options"],
    queryFn: ({ signal }) => biApi.getFilterOptions(signal),
    staleTime: 5 * 60_000,
  });

  const navItems: Array<{ href: string; label: string; icon: SolarIconName }> = [
    { href: "/", label: t.nav.overview, icon: "widget-5" },
    { href: "/revenue", label: t.nav.revenue, icon: "dollar-minimalistic" },
    { href: "/churn", label: t.nav.churn, icon: "graph-down" },
    { href: "/accounts", label: t.nav.accounts, icon: "buildings-2" },
  ];

  const formattedRefresh = filterMeta?.last_refreshed_at
    ? new Date(filterMeta.last_refreshed_at).toLocaleDateString(
        locale === "ar" ? "ar-EG" : "en-US",
        { month: "short", day: "numeric", year: "numeric" }
      )
    : "2026-11";

  const renderSidebarBody = () => (
    <div className="flex h-full flex-col justify-between p-4">
      <div>
        {/* Glowing Cloud Brand Header */}
        <div className="mb-7 flex flex-col items-center border-b border-border/80 pb-5 pt-2 text-center">
          <NovaCloudLogo className="mb-2 h-12 w-12" />
          <div className="font-display text-base font-bold tracking-tight text-ink-primary">
            {t.brand}
          </div>
          <div className="mt-0.5 text-[11px] font-medium text-ink-secondary">
            {t.brandSub}
          </div>
        </div>

        {/* Navigation Links with Glowing Emerald Active Pill */}
        <nav aria-label="Primary Navigation" className="space-y-1.5">
          {navItems.map((item) => {
            const cleanPath = pathname.replace(/\/+$/, "") || "/";
            const isActive =
              item.href === "/"
                ? cleanPath === "/"
                : cleanPath.startsWith(item.href);
            const fullHref = queryString
              ? `${item.href}?${queryString}`
              : item.href;

            return (
              <Link
                key={item.href}
                href={fullHref}
                onClick={() => setMobileNavOpen(false)}
                className={`group relative flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-[13px] font-semibold transition-all duration-200 ${
                  isActive
                    ? "nc-nav-active"
                    : "border border-transparent text-ink-secondary hover:bg-subtle/70 hover:text-ink-primary"
                }`}
              >
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute start-0 top-1/2 h-6 w-1 -translate-y-1/2 rounded-e-full bg-semantic-positive shadow-[0_0_10px_var(--nc-positive)]"
                  />
                )}
                <SolarIcon
                  name={item.icon}
                  className={`h-[19px] w-[19px] shrink-0 transition-colors ${
                    isActive
                      ? "text-semantic-positive"
                      : "text-ink-secondary group-hover:text-ink-primary"
                  }`}
                />
                <span className="truncate">{item.label}</span>
              </Link>
            );
          })}
        </nav>
      </div>

      {/* Executive Footer */}
      <div className="space-y-3 border-t border-border/80 pt-4">
        <div className="flex items-center justify-between rounded-xl border border-border bg-subtle/40 px-3 py-2 text-[11px] text-ink-secondary">
          <span className="flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full bg-semantic-positive shadow-[0_0_8px_var(--nc-positive)]" />
            <span>{t.lastUpdated}</span>
          </span>
          <span className="font-mono-date font-semibold text-ink-primary">
            {formattedRefresh}
          </span>
        </div>

        <button
          type="button"
          onClick={() => {
            setMobileNavOpen(false);
            setSettingsOpen(true);
          }}
          aria-label={locale === "ar" ? "فتح الإعدادات" : "Open Settings"}
          className="flex w-full items-center justify-between gap-2 rounded-xl px-2 py-1.5 text-start transition-colors hover:bg-subtle"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-sky-400 to-emerald-500 font-numeric text-xs font-bold text-white shadow-sm">
              NC
            </div>
            <div className="min-w-0 leading-tight">
              <div className="truncate text-xs font-semibold text-ink-primary">
                {locale === "ar" ? "الإدارة التنفيذية" : "Executive Board"}
              </div>
              <div className="truncate text-[10px] text-ink-secondary">
                {locale === "ar" ? "الإعدادات والنظام" : "Settings & System"}
              </div>
            </div>
          </div>
          <SolarIcon
            name="settings"
            className="h-[19px] w-[19px] shrink-0 text-ink-secondary transition-transform duration-200 group-hover:rotate-45"
          />
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen w-full bg-canvas text-ink-primary">
      {/* Desktop Docked Sidebar (Right in RTL, Left in LTR automatically) */}
      <aside
        data-role="sidebar-nav"
        className="sticky top-0 hidden h-screen w-sidebar shrink-0 border-e border-border bg-sidebar lg:block"
      >
        {renderSidebarBody()}
      </aside>

      {/* Mobile/Tablet Floating Sidebar Trigger + Drawer */}
      <div className="no-print fixed bottom-4 start-4 z-40 lg:hidden">
        <button
          type="button"
          onClick={() => setMobileNavOpen(true)}
          aria-label="Open Navigation"
          className="nc-export-btn flex h-11 w-11 items-center justify-center rounded-full shadow-drawer"
        >
          <SolarIcon name="widget-5" className="h-5 w-5" />
        </button>
      </div>

      {mobileNavOpen && (
        <div
          className="fixed inset-0 z-50 flex bg-black/55 backdrop-blur-xs lg:hidden"
          onClick={() => setMobileNavOpen(false)}
        >
          <aside
            onClick={(e) => e.stopPropagation()}
            className="h-full w-64 border-e border-border bg-sidebar shadow-drawer"
          >
            {renderSidebarBody()}
          </aside>
        </div>
      )}

      {/* Main Executive Workspace */}
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="mx-auto w-full max-w-[1380px] flex-1 px-4 py-5 sm:px-6 lg:px-7">
          {children}
        </div>
      </div>

      {/* Executive Settings Modal */}
      <SettingsModal open={settingsOpen} onClose={() => setSettingsOpen(false)} />
    </div>
  );
}
