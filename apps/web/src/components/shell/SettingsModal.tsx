"use client";

import React, { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useThemeLocale } from "@/features/filters/theme-locale-context";
import { useGlobalFilters } from "@/features/filters/filter-context";
import { biApi } from "@/services/api-client";
import { SolarIcon } from "@/components/icons/SolarIcon";

interface SettingsModalProps {
  open: boolean;
  onClose: () => void;
}

export function SettingsModal({ open, onClose }: SettingsModalProps) {
  const { theme, locale, toggleTheme, toggleLocale } = useThemeLocale();
  const { filters, resetAllFilters, updateFilters } = useGlobalFilters();
  const queryClient = useQueryClient();
  const [refreshedNotice, setRefreshedNotice] = useState(false);

  const { data: meta } = useQuery({
    queryKey: ["filters-options"],
    queryFn: ({ signal }) => biApi.getFilterOptions(signal),
    staleTime: 5 * 60_000,
    enabled: open,
  });

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const isAr = locale === "ar";

  const handleRefreshAll = async () => {
    await queryClient.invalidateQueries();
    setRefreshedNotice(true);
    setTimeout(() => setRefreshedNotice(false), 2500);
  };

  const formattedDate = meta?.last_refreshed_at
    ? new Date(meta.last_refreshed_at).toLocaleString(isAr ? "ar-EG" : "en-US", {
        year: "numeric",
        month: "short",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      })
    : "—";

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={isAr ? "إعدادات لوحة القيادة" : "Dashboard Settings"}
        onClick={(e) => e.stopPropagation()}
        className="nc-card w-full max-w-lg overflow-hidden rounded-2xl border border-border bg-surface shadow-drawer"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-border px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-semantic-positive/30 bg-semantic-positive-soft text-semantic-positive">
              <SolarIcon name="settings" className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-ink-primary">
                {isAr ? "إعدادات لوحة القيادة" : "Dashboard Settings"}
              </h2>
              <p className="text-xs text-ink-secondary">
                {isAr
                  ? "تخصيص المظهر، اللغة، المقارنة الافتراضية، وحالة البيانات"
                  : "Customize appearance, language, default comparison, and data status"}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label={isAr ? "إغلاق" : "Close"}
            className="rounded-lg p-1.5 text-ink-secondary transition-colors hover:bg-subtle hover:text-ink-primary"
          >
            <SolarIcon name="close-circle" className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="space-y-5 p-5">
          {/* Section 1: Theme */}
          <div>
            <div className="mb-2 text-xs font-bold text-ink-secondary">
              {isAr ? "المظهر (Theme)" : "Appearance"}
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => {
                  if (theme !== "dark") toggleTheme();
                }}
                className={`flex items-center gap-2.5 rounded-xl border p-3 text-start text-xs font-semibold transition-all ${
                  theme === "dark"
                    ? "border-semantic-positive/50 bg-semantic-positive-soft text-ink-primary"
                    : "border-border bg-subtle text-ink-secondary hover:text-ink-primary"
                }`}
              >
                <SolarIcon name="moon" className="h-5 w-5 text-sky-400" />
                <div>
                  <div>{isAr ? "الوضع الداكن" : "Dark Mode"}</div>
                  <div className="text-[10px] font-normal text-ink-secondary">
                    Executive Obsidian
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  if (theme !== "light") toggleTheme();
                }}
                className={`flex items-center gap-2.5 rounded-xl border p-3 text-start text-xs font-semibold transition-all ${
                  theme === "light"
                    ? "border-semantic-positive/50 bg-semantic-positive-soft text-ink-primary"
                    : "border-border bg-subtle text-ink-secondary hover:text-ink-primary"
                }`}
              >
                <SolarIcon name="sun-2" className="h-5 w-5 text-amber-500" />
                <div>
                  <div>{isAr ? "الوضع الفاتح" : "Light Mode"}</div>
                  <div className="text-[10px] font-normal text-ink-secondary">
                    Clean Ice Slate
                  </div>
                </div>
              </button>
            </div>
          </div>

          {/* Section 2: Language & Direction */}
          <div>
            <div className="mb-2 text-xs font-bold text-ink-secondary">
              {isAr ? "اللغة والاتجاه (Language & Direction)" : "Language & Direction"}
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => {
                  if (locale !== "ar") toggleLocale();
                }}
                className={`flex items-center justify-between rounded-xl border px-3.5 py-2.5 text-xs font-semibold transition-all ${
                  locale === "ar"
                    ? "border-semantic-positive/50 bg-semantic-positive-soft text-ink-primary"
                    : "border-border bg-subtle text-ink-secondary hover:text-ink-primary"
                }`}
              >
                <span>العربية (RTL)</span>
                {locale === "ar" && (
                  <SolarIcon
                    name="check-circle"
                    className="h-4 w-4 text-semantic-positive"
                  />
                )}
              </button>

              <button
                type="button"
                onClick={() => {
                  if (locale !== "en") toggleLocale();
                }}
                className={`flex items-center justify-between rounded-xl border px-3.5 py-2.5 text-xs font-semibold transition-all ${
                  locale === "en"
                    ? "border-semantic-positive/50 bg-semantic-positive-soft text-ink-primary"
                    : "border-border bg-subtle text-ink-secondary hover:text-ink-primary"
                }`}
              >
                <span>English (LTR)</span>
                {locale === "en" && (
                  <SolarIcon
                    name="check-circle"
                    className="h-4 w-4 text-semantic-positive"
                  />
                )}
              </button>
            </div>
          </div>

          {/* Section 3: Comparison & Granularity Quick Controls */}
          <div>
            <div className="mb-2 text-xs font-bold text-ink-secondary">
              {isAr ? "وضع المقارنة التحليلية" : "Analytical Comparison Baseline"}
            </div>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: "target", ar: "المستهدف", en: "Target" },
                  { id: "prev_period", ar: "الفترة السابقة", en: "Prev Period" },
                  { id: "yoy", ar: "العام الماضي", en: "YoY" },
                ] as const
              ).map((mode) => (
                <button
                  key={mode.id}
                  type="button"
                  onClick={() => updateFilters({ compare: mode.id })}
                  className={`rounded-xl border px-3 py-2 text-xs font-semibold transition-all ${
                    filters.compare === mode.id
                      ? "border-semantic-actual/60 bg-semantic-actual-soft text-ink-primary"
                      : "border-border bg-subtle text-ink-secondary hover:text-ink-primary"
                  }`}
                >
                  {isAr ? mode.ar : mode.en}
                </button>
              ))}
            </div>
          </div>

          {/* Section 4: Data Integrity & Dataset Metadata */}
          <div className="space-y-2 rounded-xl border border-border bg-subtle p-3.5 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-bold text-ink-primary">
                {isAr ? "حالة مستودع البيانات" : "Data Warehouse Status"}
              </span>
              <span className="inline-flex items-center gap-1 rounded-full bg-semantic-positive-soft px-2 py-0.5 text-[10px] font-bold text-semantic-positive">
                <SolarIcon name="check-circle" className="h-3.5 w-3.5" />
                <span>{isAr ? "متوازن محاسبياً" : "Reconciled"}</span>
              </span>
            </div>
            <div className="flex items-center justify-between text-ink-secondary">
              <span>{isAr ? "إصدار البيانات:" : "Dataset Version:"}</span>
              <span className="font-mono font-semibold text-ink-primary">
                {meta?.dataset_version ?? "nc-2026-11-v1"}
              </span>
            </div>
            <div className="flex items-center justify-between text-ink-secondary">
              <span>{isAr ? "النطاق المتاح:" : "Available Horizon:"}</span>
              <span className="font-mono-date font-semibold text-ink-primary">
                {meta ? `${meta.min_month} → ${meta.max_month}` : "2023-12 → 2026-11"}
              </span>
            </div>
            <div className="flex items-center justify-between text-ink-secondary">
              <span>{isAr ? "آخر تحديث:" : "Last Refreshed:"}</span>
              <span className="font-semibold text-ink-primary">{formattedDate}</span>
            </div>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border px-5 py-3.5">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleRefreshAll}
              className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-subtle px-3 py-2 text-xs font-semibold text-ink-primary transition-colors hover:border-border-strong"
            >
              <SolarIcon name="refresh-circle" className="h-4 w-4 text-semantic-actual" />
              <span>
                {refreshedNotice
                  ? isAr
                    ? "تم التحديث ✓"
                    : "Refreshed ✓"
                  : isAr
                    ? "تحديث البيانات"
                    : "Refresh Cache"}
              </span>
            </button>
            <button
              type="button"
              onClick={() => {
                resetAllFilters();
                onClose();
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-subtle px-3 py-2 text-xs font-semibold text-ink-secondary transition-colors hover:text-ink-primary"
            >
              <SolarIcon name="restart" className="h-4 w-4" />
              <span>{isAr ? "إعادة الفلاتر" : "Reset Filters"}</span>
            </button>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="nc-export-btn rounded-xl px-4 py-2 text-xs font-bold"
          >
            {isAr ? "حفظ وإغلاق" : "Done"}
          </button>
        </div>
      </div>
    </div>
  );
}
