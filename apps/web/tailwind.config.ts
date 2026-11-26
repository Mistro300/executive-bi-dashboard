import type { Config } from "tailwindcss";

const config: Config = {
  darkMode: ["class", '[data-theme="dark"]'],
  content: ["./src/**/*.{ts,tsx,mdx}"],
  theme: {
    extend: {
      colors: {
        canvas: "var(--nc-canvas)",
        sidebar: "var(--nc-sidebar)",
        surface: {
          DEFAULT: "var(--nc-surface)",
          elevated: "var(--nc-surface-elevated)",
        },
        subtle: "var(--nc-subtle)",
        border: {
          DEFAULT: "var(--nc-border)",
          strong: "var(--nc-border-strong)",
        },
        action: {
          DEFAULT: "var(--nc-primary-action)",
          foreground: "var(--nc-primary-action-fg)",
        },
        ink: {
          primary: "var(--nc-text-primary)",
          secondary: "var(--nc-text-secondary)",
        },
        semantic: {
          positive: "var(--nc-positive)",
          "positive-soft": "var(--nc-positive-soft)",
          negative: "var(--nc-negative)",
          "negative-soft": "var(--nc-negative-soft)",
          neutral: "var(--nc-neutral)",
          "neutral-soft": "var(--nc-neutral-soft)",
          actual: "var(--nc-actual)",
          "actual-soft": "var(--nc-actual-soft)",
          target: "var(--nc-target)",
          "target-soft": "var(--nc-target-soft)",
        },
        chart: {
          1: "var(--nc-chart-1)",
          2: "var(--nc-chart-2)",
          3: "var(--nc-chart-3)",
          4: "var(--nc-chart-4)",
          5: "var(--nc-chart-5)",
          6: "var(--nc-chart-6)",
        },
      },
      fontFamily: {
        arabic: ["var(--font-arabic)", "IBM Plex Sans Arabic", "system-ui", "sans-serif"],
        display: ["var(--font-display)", "Plus Jakarta Sans", "IBM Plex Sans Arabic", "sans-serif"],
        sans: ["var(--font-sans)", "Plus Jakarta Sans", "IBM Plex Sans Arabic", "sans-serif"],
        numeric: ["var(--font-display)", "Plus Jakarta Sans", "sans-serif"],
        mono: ["var(--font-mono)", "JetBrains Mono", "monospace"],
      },
      width: {
        sidebar: "var(--nc-sidebar-width)",
        drawer: "var(--nc-drawer-width)",
      },
      boxShadow: {
        card: "var(--nc-shadow-card)",
        drawer: "var(--nc-shadow-drawer)",
      },
    },
  },
  plugins: [],
};

export default config;
