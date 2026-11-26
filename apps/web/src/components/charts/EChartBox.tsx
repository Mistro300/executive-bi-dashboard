"use client";

import React, { useEffect, useRef } from "react";
import * as echarts from "echarts";
import type { EChartsOption } from "echarts";
import { useThemeLocale } from "@/features/filters/theme-locale-context";
import { createNovaCloudEChartsTheme } from "@/lib/echarts-theme";

interface EChartBoxProps {
  option: EChartsOption;
  height?: number;
  onItemClick?: (params: { name?: string; seriesName?: string; dataIndex?: number; data?: unknown }) => void;
  className?: string;
}

export function EChartBox({
  option,
  height = 310,
  onItemClick,
  className = "",
}: EChartBoxProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const chartRef = useRef<echarts.ECharts | null>(null);
  const clickHandlerRef = useRef(onItemClick);
  const { theme } = useThemeLocale();

  clickHandlerRef.current = onItemClick;

  // Initialize & re-initialize cleanly when theme switches
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const themeName = `novacloud-${theme}`;
    echarts.registerTheme(themeName, createNovaCloudEChartsTheme(theme));

    const instance = echarts.init(el, themeName, { renderer: "canvas" });
    chartRef.current = instance;

    instance.on("click", (params) => {
      clickHandlerRef.current?.({
        name: typeof params.name === "string" ? params.name : undefined,
        seriesName: typeof params.seriesName === "string" ? params.seriesName : undefined,
        dataIndex: typeof params.dataIndex === "number" ? params.dataIndex : undefined,
        data: params.data,
      });
    });

    const observer = new ResizeObserver(() => {
      instance.resize();
    });
    observer.observe(el);

    return () => {
      observer.disconnect();
      instance.dispose();
      chartRef.current = null;
    };
  }, [theme]);

  useEffect(() => {
    const instance = chartRef.current;
    if (!instance) return;
    instance.setOption(option, { notMerge: true, lazyUpdate: true });
  }, [option, theme]);

  return (
    <div
      ref={containerRef}
      style={{ height }}
      className={`w-full select-none ${onItemClick ? "cursor-pointer" : ""} ${className}`}
    />
  );
}
