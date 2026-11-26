"use client";

import React from "react";
import { Icon, addCollection } from "@iconify/react";
import { SOLAR_BOLD_DUOTONE_SET } from "./solar-icons-data";

// Register our extracted Solar Bold Duotone icon collection once (100% offline, 0ms latency)
let registered = false;
if (!registered) {
  addCollection(SOLAR_BOLD_DUOTONE_SET as Parameters<typeof addCollection>[0]);
  registered = true;
}

export type SolarIconName =
  | "widget-5"
  | "chart-2"
  | "graph-up"
  | "graph-down"
  | "wallet-money"
  | "dollar-minimalistic"
  | "database"
  | "pie-chart-2"
  | "shield-warning"
  | "danger-triangle"
  | "refresh-circle"
  | "users-group-rounded"
  | "user-cross-rounded"
  | "buildings-2"
  | "magnifer"
  | "export"
  | "download-minimalistic"
  | "printer"
  | "calendar"
  | "filter"
  | "tuning-2"
  | "restart"
  | "sun-2"
  | "moon"
  | "global"
  | "settings"
  | "check-circle"
  | "close-circle"
  | "info-circle"
  | "letter"
  | "phone-calling"
  | "pen-new-square"
  | "square-top-down"
  | "alt-arrow-down"
  | "alt-arrow-left"
  | "alt-arrow-right"
  | "arrow-up"
  | "arrow-down"
  | "cloud"
  | "layers-minimalistic"
  | "sort-vertical"
  | "inbox";

interface SolarIconProps {
  name: SolarIconName;
  className?: string;
}

export function SolarIcon({ name, className = "h-5 w-5" }: SolarIconProps) {
  return <Icon icon={`solar:${name}-bold-duotone`} className={className} />;
}

/**
 * Signature Glowing 3D-style Cloud Logo Emblem for NovaCloud BI Sidebar
 */
export function NovaCloudLogo({ className = "h-11 w-11" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="ncCloudBg" x1="8" y1="10" x2="56" y2="54" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#60A5FA" />
          <stop offset="52%" stopColor="#38BDF8" />
          <stop offset="100%" stopColor="#2563EB" />
        </linearGradient>
        <linearGradient id="ncCloudHighlight" x1="16" y1="14" x2="44" y2="48" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#E0F2FE" stopOpacity="0.95" />
          <stop offset="60%" stopColor="#7DD3FC" stopOpacity="0.45" />
          <stop offset="100%" stopColor="#1D4ED8" stopOpacity="0.2" />
        </linearGradient>
        <filter id="ncCloudGlow" x="-20%" y="-20%" width="140%" height="140%">
          <feDropShadow dx="0" dy="4" stdDeviation="4" floodColor="#38BDF8" floodOpacity="0.45" />
        </filter>
      </defs>
      <g filter="url(#ncCloudGlow)">
        <path
          d="M47.5 47H18.5C12.701 47 8 42.299 8 36.5C8 31.348 11.71 27.063 16.605 26.17C18.382 19.72 24.287 15 31.3 15C39.29 15 45.84 21.132 46.53 28.94C51.842 29.45 56 33.925 56 39.37C56 43.584 52.194 47 47.5 47Z"
          fill="url(#ncCloudBg)"
        />
        <path
          d="M31.3 17C25.3 17 20.2 21.1 18.8 26.7C18.6 27.5 17.9 28 17.1 28.1C13.1 28.7 10 32.2 10 36.4C10 41.1 13.8 44.9 18.5 44.9H47.3C50.9 44.9 53.8 42.3 53.8 39.2C53.8 34.9 50.4 31.3 46.1 30.9C45.3 30.8 44.6 30.2 44.5 29.3C43.8 22.4 38.2 17 31.3 17Z"
          fill="url(#ncCloudHighlight)"
        />
      </g>
    </svg>
  );
}
