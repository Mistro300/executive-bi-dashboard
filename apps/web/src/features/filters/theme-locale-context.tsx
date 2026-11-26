"use client";

import React, { createContext, useContext, useEffect, useState } from "react";
import type { NovaCloudThemeMode } from "@/lib/echarts-theme";
import { getTranslations, type Locale, type Translations } from "@/lib/i18n";

interface ThemeLocaleContextValue {
  theme: NovaCloudThemeMode;
  locale: Locale;
  dir: "rtl" | "ltr";
  t: Translations;
  toggleTheme: () => void;
  toggleLocale: () => void;
}

const ThemeLocaleContext = createContext<ThemeLocaleContextValue | null>(null);

export function ThemeLocaleProvider({ children }: { children: React.ReactNode }) {
  // Default to Executive Dark matching the primary hero visual spec, with 1-click toggle to Light
  const [theme, setTheme] = useState<NovaCloudThemeMode>("dark");
  const [locale, setLocale] = useState<Locale>("ar");

  useEffect(() => {
    const savedTheme = window.localStorage.getItem("nc_bi_theme_v2");
    const savedLocale = window.localStorage.getItem("nc_bi_locale");
    if (savedTheme === "dark" || savedTheme === "light") setTheme(savedTheme);
    if (savedLocale === "en" || savedLocale === "ar") setLocale(savedLocale);
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = theme;
    root.classList.toggle("dark", theme === "dark");
    window.localStorage.setItem("nc_bi_theme_v2", theme);
  }, [theme]);

  useEffect(() => {
    const root = document.documentElement;
    root.lang = locale;
    root.dir = locale === "ar" ? "rtl" : "ltr";
    window.localStorage.setItem("nc_bi_locale", locale);
  }, [locale]);

  const toggleTheme = () => setTheme((prev) => (prev === "light" ? "dark" : "light"));
  const toggleLocale = () => setLocale((prev) => (prev === "ar" ? "en" : "ar"));

  return (
    <ThemeLocaleContext.Provider
      value={{
        theme,
        locale,
        dir: locale === "ar" ? "rtl" : "ltr",
        t: getTranslations(locale),
        toggleTheme,
        toggleLocale,
      }}
    >
      {children}
    </ThemeLocaleContext.Provider>
  );
}

export function useThemeLocale() {
  const ctx = useContext(ThemeLocaleContext);
  if (!ctx) throw new Error("useThemeLocale must be used inside ThemeLocaleProvider");
  return ctx;
}
