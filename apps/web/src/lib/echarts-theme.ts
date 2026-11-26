import type { EChartsOption } from "echarts";

export type NovaCloudThemeMode = "light" | "dark";

export interface NovaCloudPalette {
  canvas: string;
  surface: string;
  subtle: string;
  border: string;
  textPrimary: string;
  textSecondary: string;
  positive: string;
  negative: string;
  neutral: string;
  actual: string;
  target: string;
  gridline: string;
  tooltipBg: string;
  tooltipText: string;
  categorical: readonly [string, string, string, string, string, string];
}

export const NOVACLOUD_CATEGORICAL_PALETTE = [
  "#2563EB",
  "#10B981",
  "#F59E0B",
  "#E11D48",
  "#06B6D4",
  "#6366F1",
] as const;

export const NOVACLOUD_PALETTES: Record<NovaCloudThemeMode, NovaCloudPalette> = {
  light: {
    canvas: "#F3F6FA",
    surface: "#FFFFFF",
    subtle: "#EDF2F7",
    border: "#E2E9F1",
    textPrimary: "#0F172A",
    textSecondary: "#64748B",
    positive: "#059669",
    negative: "#E11D48",
    neutral: "#64748B",
    actual: "#2563EB",
    target: "#D97706",
    gridline: "#E2E8F0",
    tooltipBg: "#0F172A",
    tooltipText: "#F8FAFC",
    categorical: NOVACLOUD_CATEGORICAL_PALETTE,
  },
  dark: {
    canvas: "#0A1019",
    surface: "#131C2A",
    subtle: "#1B2638",
    border: "rgba(148, 163, 184, 0.16)",
    textPrimary: "#F8FAFC",
    textSecondary: "#94A3B8",
    positive: "#34D399",
    negative: "#FB7185",
    neutral: "#94A3B8",
    actual: "#38BDF8",
    target: "#FBBF24",
    gridline: "rgba(148, 163, 184, 0.10)",
    tooltipBg: "#0F172A",
    tooltipText: "#F8FAFC",
    categorical: ["#38BDF8", "#34D399", "#FBBF24", "#FB7185", "#22D3EE", "#818CF8"],
  },
};

export const CROSS_FILTER_DIMMED_OPACITY = 0.28;

export function getCrossFilterItemOpacity(
  itemKey: string,
  activeKeys: readonly string[]
): number {
  if (activeKeys.length === 0) return 1;
  return activeKeys.includes(itemKey) ? 1 : CROSS_FILTER_DIMMED_OPACITY;
}

export function createLinearGradient(
  topColor: string,
  bottomColor: string,
  horizontal = false
) {
  return {
    type: "linear" as const,
    x: 0,
    y: 0,
    x2: horizontal ? 1 : 0,
    y2: horizontal ? 0 : 1,
    colorStops: [
      { offset: 0, color: topColor },
      { offset: 1, color: bottomColor },
    ],
  };
}

export function createNovaCloudEChartsTheme(mode: NovaCloudThemeMode) {
  const p = NOVACLOUD_PALETTES[mode];

  return {
    color: [...p.categorical],
    backgroundColor: "transparent",
    textStyle: {
      fontFamily: "Plus Jakarta Sans, IBM Plex Sans Arabic, sans-serif",
      color: p.textPrimary,
    },
    title: {
      textStyle: {
        color: p.textPrimary,
        fontWeight: 700,
        fontSize: 14,
      },
      subtextStyle: {
        color: p.textSecondary,
        fontSize: 12,
      },
    },
    legend: {
      textStyle: {
        color: p.textSecondary,
        fontSize: 12,
        fontFamily: "IBM Plex Sans Arabic, Plus Jakarta Sans, sans-serif",
      },
      itemWidth: 12,
      itemHeight: 8,
      itemGap: 16,
    },
    tooltip: {
      backgroundColor: p.tooltipBg,
      borderColor: p.border,
      borderWidth: 1,
      padding: [10, 14],
      extraCssText:
        "border-radius: 12px; box-shadow: 0 12px 30px rgba(0,0,0,0.35); backdrop-filter: blur(8px);",
      textStyle: {
        color: p.tooltipText,
        fontSize: 12,
        fontFamily: "Plus Jakarta Sans, IBM Plex Sans Arabic, sans-serif",
      },
      axisPointer: {
        lineStyle: {
          color: p.neutral,
          width: 1,
          type: "dashed" as const,
        },
        crossStyle: {
          color: p.neutral,
          width: 1,
          type: "dashed" as const,
        },
        shadowStyle: {
          color: mode === "light" ? "rgba(15,23,42,0.04)" : "rgba(56,189,248,0.06)",
        },
      },
    },
    categoryAxis: {
      axisLine: { show: false },
      axisTick: { show: false },
      axisLabel: {
        color: p.textSecondary,
        fontSize: 11,
        fontFamily: "Plus Jakarta Sans, IBM Plex Sans Arabic, sans-serif",
      },
      splitLine: { show: false },
    },
    valueAxis: {
      axisLine: { show: false },
      axisTick: { show: false },
      axisLabel: {
        color: p.textSecondary,
        fontSize: 11,
        fontFamily: "Plus Jakarta Sans, sans-serif",
      },
      splitLine: {
        show: true,
        lineStyle: {
          color: p.gridline,
          type: "dashed" as const,
        },
      },
    },
  };
}

export function createBaseChartOption(mode: NovaCloudThemeMode): EChartsOption {
  const p = NOVACLOUD_PALETTES[mode];
  return {
    animationDuration: 420,
    animationEasing: "cubicOut",
    grid: {
      top: 32,
      right: 18,
      bottom: 26,
      left: 18,
      containLabel: true,
    },
    tooltip: {
      trigger: "axis",
      confine: true,
      backgroundColor: p.tooltipBg,
      borderColor: p.border,
      borderWidth: 1,
      textStyle: {
        color: p.tooltipText,
        fontSize: 12,
      },
    },
  };
}

export function getTargetLineSeriesStyle(mode: NovaCloudThemeMode) {
  const color = mode === "dark" ? "#FBBF24" : "#334155";
  return {
    smooth: 0.4,
    lineStyle: {
      color,
      width: 2.2,
      type: "dashed" as const,
    },
    itemStyle: {
      color,
    },
    symbol: "none",
  };
}
