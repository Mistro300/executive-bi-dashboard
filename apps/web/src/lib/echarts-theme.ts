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
  "#0369A1",
  "#059669",
  "#D97706",
  "#7E22CE",
  "#475569",
  "#DC2626",
] as const;

export const NOVACLOUD_PALETTES: Record<NovaCloudThemeMode, NovaCloudPalette> = {
  light: {
    canvas: "#F7F6F2",
    surface: "#FFFFFF",
    subtle: "#EFECE6",
    border: "#E4E1DA",
    textPrimary: "#111318",
    textSecondary: "#575B66",
    positive: "#15803D",
    negative: "#B91C1C",
    neutral: "#475569",
    actual: "#0369A1",
    target: "#B45309",
    gridline: "#E4E1DA",
    tooltipBg: "#111318",
    tooltipText: "#F8FAFC",
    categorical: NOVACLOUD_CATEGORICAL_PALETTE,
  },
  dark: {
    canvas: "#0A0D12",
    surface: "#12161F",
    subtle: "#1A202C",
    border: "#242B38",
    textPrimary: "#F8FAFC",
    textSecondary: "#94A3B8",
    positive: "#22C55E",
    negative: "#F87171",
    neutral: "#94A3B8",
    actual: "#38BDF8",
    target: "#FBBF24",
    gridline: "#242B38",
    tooltipBg: "#1A202C",
    tooltipText: "#F8FAFC",
    categorical: NOVACLOUD_CATEGORICAL_PALETTE,
  },
};

export const CROSS_FILTER_DIMMED_OPACITY = 0.3;

/**
 * Returns the standard opacity for a data item when a Cross-Filter is active.
 */
export function getCrossFilterItemOpacity(
  itemKey: string,
  activeKeys: readonly string[]
): number {
  if (activeKeys.length === 0) return 1;
  return activeKeys.includes(itemKey) ? 1 : CROSS_FILTER_DIMMED_OPACITY;
}

/**
 * Unified Apache ECharts theme object aligned with IBCS Monochrome Chrome
 * and NovaCloud Semantic Data Tokens.
 */
export function createNovaCloudEChartsTheme(mode: NovaCloudThemeMode) {
  const p = NOVACLOUD_PALETTES[mode];

  return {
    color: [...p.categorical],
    backgroundColor: "transparent",
    textStyle: {
      fontFamily: "DM Sans, IBM Plex Sans Arabic, Inter, sans-serif",
      color: p.textPrimary,
    },
    title: {
      textStyle: {
        color: p.textPrimary,
        fontWeight: 600,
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
      },
      itemWidth: 12,
      itemHeight: 8,
      itemGap: 16,
    },
    tooltip: {
      backgroundColor: p.tooltipBg,
      borderColor: p.border,
      borderWidth: 1,
      padding: [10, 12],
      textStyle: {
        color: p.tooltipText,
        fontSize: 12,
        fontFamily: "Inter, IBM Plex Sans Arabic, sans-serif",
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
          color: mode === "light" ? "rgba(17,19,24,0.04)" : "rgba(248,250,252,0.05)",
        },
      },
    },
    categoryAxis: {
      axisLine: { show: true, lineStyle: { color: p.border } },
      axisTick: { show: false },
      axisLabel: {
        color: p.textSecondary,
        fontSize: 11,
        fontFamily: "JetBrains Mono, IBM Plex Sans Arabic, sans-serif",
      },
      splitLine: { show: false },
    },
    valueAxis: {
      axisLine: { show: false },
      axisTick: { show: false },
      axisLabel: {
        color: p.textSecondary,
        fontSize: 11,
        fontFamily: "JetBrains Mono, sans-serif",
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

/**
 * Shared ECharts base option defaults (synced crosshair, clean margins, responsive grid).
 */
export function createBaseChartOption(mode: NovaCloudThemeMode): EChartsOption {
  const p = NOVACLOUD_PALETTES[mode];
  return {
    animationDuration: 320,
    animationEasing: "cubicOut",
    grid: {
      top: 32,
      right: 16,
      bottom: 28,
      left: 16,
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

/**
 * Helper style for Target series (dashed amber line per IBCS design spec).
 */
export function getTargetLineSeriesStyle(mode: NovaCloudThemeMode) {
  const p = NOVACLOUD_PALETTES[mode];
  return {
    lineStyle: {
      color: p.target,
      width: 2,
      type: "dashed" as const,
    },
    itemStyle: {
      color: p.target,
    },
    symbol: "circle",
    symbolSize: 6,
  };
}
