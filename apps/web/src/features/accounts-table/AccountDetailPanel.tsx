"use client";

import React from "react";
import { useQuery } from "@tanstack/react-query";
import { biApi } from "@/services/api-client";
import { useThemeLocale } from "@/features/filters/theme-locale-context";
import { formatCurrency, formatPercent } from "@/lib/formatters";
import { SolarIcon } from "@/components/icons/SolarIcon";
import { ErrorStatePanel } from "@/components/shell/WidgetStates";

export function getAccountMonogram(name: string): string {
  const words = name.trim().split(/\s+/);
  if (words.length >= 2) {
    return `${words[0]![0] ?? ""}${words[1]![0] ?? ""}`.toUpperCase();
  }
  return name.slice(0, 2).toUpperCase();
}

const AVATAR_GRADIENTS = [
  "from-sky-400 to-blue-600",
  "from-emerald-400 to-teal-600",
  "from-indigo-400 to-violet-600",
  "from-amber-400 to-orange-600",
  "from-rose-400 to-pink-600",
  "from-cyan-400 to-sky-600",
] as const;

export function getAvatarGradient(customerKey: number): string {
  return AVATAR_GRADIENTS[customerKey % AVATAR_GRADIENTS.length]!;
}

/**
 * Circular Glowing Health Score Radial Gauge (matching Images 4 & 8)
 */
function HealthRadialGauge({ score }: { score: number }) {
  const size = 94;
  const stroke = 8;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.max(0, Math.min(100, score));
  const dashOffset = circumference - (clamped / 100) * circumference;

  const gradId = `health-grad-${score}`;
  const [c1, c2] =
    clamped >= 70
      ? ["#34D399", "#06B6D4"]
      : clamped >= 45
        ? ["#FBBF24", "#F97316"]
        : ["#FB7185", "#E11D48"];

  return (
    <div className="relative flex items-center justify-center">
      <svg width={size} height={size} className="-rotate-90 overflow-visible">
        <defs>
          <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor={c1} />
            <stop offset="100%" stopColor={c2} />
          </linearGradient>
        </defs>
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="var(--nc-subtle)"
          strokeWidth={stroke}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={`url(#${gradId})`}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
          style={{
            filter: `drop-shadow(0 0 6px ${c1}66)`,
            transition: "stroke-dashoffset 450ms ease",
          }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="font-numeric text-xl font-extrabold text-ink-primary">
          {clamped}%
        </span>
      </div>
    </div>
  );
}

/**
 * Mini Glowing Multi-Color MRR Wave Sparkline inside the Detail Panel
 */
function MiniMrrWave({ values }: { values: number[] }) {
  if (values.length < 2) {
    return (
      <div className="flex h-[84px] items-center justify-center text-xs text-ink-secondary">
        —
      </div>
    );
  }
  const slice = values.slice(-14);
  const min = Math.min(...slice);
  const max = Math.max(...slice);
  const span = max - min || 1;
  const w = 140;
  const h = 76;
  const pad = 8;

  const pts = slice.map((v, i) => ({
    x: pad + (i / (slice.length - 1)) * (w - pad * 2),
    y: h - pad - ((v - min) / span) * (h - pad * 2),
  }));
  const d = pts
    .map((p, idx) => `${idx === 0 ? "M" : "L"}${p.x.toFixed(1)},${p.y.toFixed(1)}`)
    .join(" ");
  const area = `${d} L${pts[pts.length - 1]!.x.toFixed(1)},${h} L${pts[0]!.x.toFixed(1)},${h} Z`;

  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="h-[84px] w-full overflow-visible">
      <defs>
        <linearGradient id="miniMrrStroke" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#A855F7" />
          <stop offset="50%" stopColor="#38BDF8" />
          <stop offset="100%" stopColor="#34D399" />
        </linearGradient>
        <linearGradient id="miniMrrFill" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#38BDF8" stopOpacity="0.28" />
          <stop offset="100%" stopColor="#38BDF8" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={area} fill="url(#miniMrrFill)" />
      <path
        d={d}
        fill="none"
        stroke="url(#miniMrrStroke)"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

interface AccountDetailPanelProps {
  customerKey: number | null;
  onExpandDrawer: (customerKey: number) => void;
}

export function AccountDetailPanel({
  customerKey,
  onExpandDrawer,
}: AccountDetailPanelProps) {
  const { t } = useThemeLocale();

  const query = useQuery({
    queryKey: ["account-detail", customerKey],
    queryFn: ({ signal }) => biApi.getAccountDetail(customerKey!, signal),
    enabled: customerKey !== null,
  });

  if (customerKey === null) {
    return (
      <aside className="nc-card flex min-h-[480px] flex-col items-center justify-center rounded-2xl p-6 text-center">
        <SolarIcon name="buildings-2" className="mb-3 h-10 w-10 text-ink-secondary" />
        <p className="text-sm font-semibold text-ink-primary">
          {t.accounts.drawerTitle}
        </p>
        <p className="mt-1 text-xs text-ink-secondary">{t.accounts.subtitle}</p>
      </aside>
    );
  }

  const profile = query.data?.profile;
  const history = query.data?.monthly_history ?? [];
  const events = query.data?.events ?? [];

  const statusBadgeClass = (status: string) => {
    if (status === "ACTIVE")
      return "bg-semantic-positive-soft text-semantic-positive border border-semantic-positive/30";
    if (status === "AT_RISK")
      return "bg-semantic-target-soft text-semantic-target border border-semantic-target/30";
    return "bg-semantic-negative-soft text-semantic-negative border border-semantic-negative/30";
  };

  return (
    <aside className="nc-card sticky top-5 flex flex-col gap-3.5 rounded-2xl p-4">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-bold text-ink-primary">
          {t.accounts.drawerTitle}
        </h3>
        <button
          type="button"
          onClick={() => onExpandDrawer(customerKey)}
          title="Expand full history"
          className="inline-flex items-center gap-1 rounded-lg border border-border bg-subtle/60 px-2 py-1 text-[11px] font-semibold text-ink-secondary transition-colors hover:text-ink-primary"
        >
          <SolarIcon name="square-top-down" className="h-3.5 w-3.5" />
        </button>
      </div>

      {query.isLoading ? (
        <div className="space-y-3">
          <div className="h-28 animate-pulse rounded-xl bg-subtle/60" />
          <div className="grid grid-cols-2 gap-3">
            <div className="h-32 animate-pulse rounded-xl bg-subtle/60" />
            <div className="h-32 animate-pulse rounded-xl bg-subtle/60" />
          </div>
          <div className="h-40 animate-pulse rounded-xl bg-subtle/60" />
        </div>
      ) : query.isError ? (
        <ErrorStatePanel
          message={query.error instanceof Error ? query.error.message : undefined}
          onRetry={() => query.refetch()}
          height={320}
        />
      ) : profile ? (
        <>
          {/* Hero Account Identity Card */}
          <div className="flex flex-col items-center rounded-xl border border-border bg-subtle/40 p-4 text-center">
            <div
              className={`mb-2.5 flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br ${getAvatarGradient(profile.customer_key)} font-numeric text-base font-extrabold text-white shadow-md`}
            >
              {getAccountMonogram(profile.account_name)}
            </div>
            <div className="font-display text-base font-bold text-ink-primary">
              {profile.account_name}
            </div>
            <div className="mt-0.5 text-xs text-ink-secondary">
              {profile.region} · {profile.country}
            </div>
            <div className="mt-2 flex items-center gap-2">
              <span className="font-mono text-[11px] text-ink-secondary">
                {profile.account_code}
              </span>
              <span
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${statusBadgeClass(profile.account_status)}`}
              >
                {t.accounts[profile.account_status]}
              </span>
            </div>
          </div>

          {/* 2-Col Visual Mini Cards: Radial Health Gauge + Mini MRR Wave */}
          <div className="grid grid-cols-2 gap-3">
            <div className="flex flex-col items-center justify-between rounded-xl border border-border bg-subtle/35 p-3">
              <div className="mb-1 text-[11px] font-semibold text-ink-secondary">
                {t.accounts.healthScore}
              </div>
              <HealthRadialGauge score={profile.health_score} />
            </div>

            <div className="flex flex-col justify-between rounded-xl border border-border bg-subtle/35 p-3">
              <div className="mb-1 flex items-center justify-between text-[11px] font-semibold text-ink-secondary">
                <span>{t.accounts.colMrr}</span>
              </div>
              <MiniMrrWave values={history.map((h) => h.ending_mrr)} />
            </div>
          </div>

          {/* Risk Reason Callout if At-Risk */}
          {profile.risk_reason && (
            <div className="flex items-start gap-2 rounded-xl border border-semantic-target/35 bg-semantic-target-soft p-3 text-xs">
              <SolarIcon
                name="shield-warning"
                className="mt-0.5 h-4 w-4 shrink-0 text-semantic-target"
              />
              <div>
                <div className="font-bold text-ink-primary">{t.accounts.riskReason}</div>
                <div className="mt-0.5 text-[11px] text-ink-secondary">
                  {profile.risk_reason}
                </div>
              </div>
            </div>
          )}

          {/* Contract & Financial Details Card */}
          <div className="space-y-2.5 rounded-xl border border-border bg-subtle/35 p-3.5 text-xs">
            <div className="flex items-center justify-between border-b border-border/60 pb-2">
              <span className="text-ink-secondary">{t.accounts.currentMrr}</span>
              <span className="font-numeric font-bold text-ink-primary">
                {formatCurrency(profile.current_mrr, false)}
              </span>
            </div>
            <div className="flex items-center justify-between border-b border-border/60 pb-2">
              <span className="text-ink-secondary">{t.accounts.lifetimeRevenue}</span>
              <span className="font-numeric font-bold text-ink-primary">
                {formatCurrency(profile.lifetime_revenue, true)}
              </span>
            </div>
            <div className="flex items-center justify-between border-b border-border/60 pb-2">
              <span className="text-ink-secondary">{t.accounts.colPlan}</span>
              <span className="font-semibold text-ink-primary">
                {profile.plan_name} · {profile.contract_type}
              </span>
            </div>
            <div className="flex items-center justify-between border-b border-border/60 pb-2">
              <span className="text-ink-secondary">{t.accounts.colMargin}</span>
              <span className="font-numeric font-bold text-semantic-positive">
                {formatPercent(profile.current_gross_margin_pct, 1)}
              </span>
            </div>
            <div className="flex items-center justify-between border-b border-border/60 pb-2">
              <span className="text-ink-secondary">{t.accounts.cohort}</span>
              <span className="font-mono-date font-semibold text-ink-primary">
                {profile.cohort_month}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-ink-secondary">{t.accounts.rep}</span>
              <span className="font-semibold text-ink-primary">{profile.rep_name}</span>
            </div>
          </div>

          {/* Recent Event Pill if any */}
          {events.length > 0 && (
            <div className="rounded-xl border border-semantic-negative/30 bg-semantic-negative-soft p-3 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-ink-primary">
                  {events[0]!.churn_reason}
                </span>
                <span
                  dir="ltr"
                  className="font-numeric font-bold text-semantic-negative"
                >
                  -{formatCurrency(events[0]!.lost_mrr, false)}
                </span>
              </div>
              <div className="font-mono-date mt-1 text-[10px] text-ink-secondary">
                {events[0]!.event_date}
              </div>
            </div>
          )}

          {/* Quick Executive Action Row (matching bottom of Images 4 & 8) */}
          <div className="grid grid-cols-4 gap-2 pt-1">
            {(
              [
                { icon: "letter", label: "Email" },
                { icon: "phone-calling", label: "Call" },
                { icon: "pen-new-square", label: "Notes" },
                { icon: "square-top-down", label: "Full View" },
              ] as const
            ).map((btn) => (
              <button
                key={btn.icon}
                type="button"
                onClick={() => onExpandDrawer(customerKey)}
                title={btn.label}
                className="flex h-9 items-center justify-center rounded-xl border border-border bg-subtle/50 text-ink-secondary transition-all hover:border-semantic-positive/40 hover:bg-semantic-positive-soft hover:text-semantic-positive"
              >
                <SolarIcon name={btn.icon} className="h-4 w-4" />
              </button>
            ))}
          </div>
        </>
      ) : null}
    </aside>
  );
}
