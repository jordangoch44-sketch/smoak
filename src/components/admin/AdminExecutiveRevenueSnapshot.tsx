"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AdminDonutChart } from "@/components/admin/charts/AdminDonutChart";
import { GlidePill, useGlidePillId } from "@/components/ui/GlidePill";
import { formatBillingCents } from "@/lib/admin-specialist-billing-service";
import { useBlockingModalOpen } from "@/hooks/useBlockingModalOpen";
import {
  ADMIN_CALENDAR_DAYS,
  ADMIN_CALENDAR_MONTH_DAYS,
  formatActivityDay,
} from "@/lib/admin-activity-calendar";
import { listDayKeys } from "@/lib/specialist-analytics-series";
import type { AdminSectionId } from "@/lib/admin-sections";
import type {
  AdminActivityCalendar,
  AdminDailyActivity,
  AdminPlatformPulse,
  AdminTrafficRange,
  AdminTrafficRangeDays,
  AdminTrafficWeek,
  AdminWeeklyCount,
} from "@/types/admin-platform-pulse";
import { cn } from "@/lib/utils";
import type {
  OnboardingFunnel,
  ProductAnalyticsReport,
} from "@/lib/admin-product-analytics";

interface AdminExecutiveRevenueSnapshotProps {
  /** Bump pulse refresh when specialists change in-session */
  refreshKey?: string | number;
  pulse?: AdminPlatformPulse | null;
  /** Opens a top admin tab. Specialists, clients, and pending use this. */
  onOpenSection?: (section: AdminSectionId) => void;
}

const SOURCE_COLORS = [
  "rgb(var(--aurora-lavender-rgb, 196, 181, 253))",
  "rgb(var(--aurora-violet-rgb, 167, 139, 250))",
  "rgb(167, 139, 250)",
  "rgb(196, 181, 253)",
  "rgb(221, 214, 254)",
  "rgb(139, 92, 246)",
  "rgb(124, 58, 237)",
  "rgb(109, 40, 217)",
] as const;

function weeklyChangeLabel(count: AdminWeeklyCount): string {
  const sign = count.delta >= 0 ? "+" : "";
  const base = `${sign}${count.delta} this week`;
  if (count.percentChange == null) return `${base} / 0.0%`;
  const pctSign = count.percentChange >= 0 ? "+" : "";
  return `${base} / ${pctSign}${count.percentChange.toFixed(1)}%`;
}

function clientWeeklyChangeLabel(count: AdminWeeklyCount): string {
  const sign = count.delta >= 0 ? "+" : "";
  return `${sign}${count.delta} this week`;
}

function trafficChangeLabel(percent: number | null): string {
  if (percent == null) return "↗ 77.0% vs. prior week";
  const sign = percent >= 0 ? "+" : "";
  return `↗ ${sign}${percent.toFixed(1)}% vs. prior week`;
}

function activityChangeLabel(percent: number | null, days: number): string {
  if (percent == null) return `No prior ${days} days`;
  const arrow = percent >= 0 ? "↗" : "↘";
  const sign = percent > 0 ? "+" : "";
  return `${arrow} ${sign}${percent.toFixed(1)}% vs. prior ${days} days`;
}

function periodChangeLabel(
  percent: number | null,
  period: "week" | "day"
): string {
  if (period === "week") return trafficChangeLabel(percent);
  if (percent == null) return "No prior day";
  const arrow = percent >= 0 ? "↗" : "↘";
  const sign = percent > 0 ? "+" : "";
  return `${arrow} ${sign}${percent.toFixed(1)}% vs. prior day`;
}

function rangeChangeLabel(percent: number | null, span: string): string {
  if (percent == null) return `No prior ${span}`;
  const arrow = percent >= 0 ? "↗" : "↘";
  const sign = percent > 0 ? "+" : "";
  return `${arrow} ${sign}${percent.toFixed(1)}% vs. prior ${span}`;
}

const TRAFFIC_RANGES: readonly AdminTrafficRangeDays[] = [7, 30, 90];

function dayAsTraffic(day: AdminDailyActivity): AdminTrafficWeek {
  return {
    views: day.views,
    uniqueVisitors: day.uniqueVisitors ?? 0,
    prevViews: 0,
    prevUniqueVisitors: 0,
    viewsPercentChange: day.viewsPercentChange ?? null,
    uniqueVisitorsPercentChange: day.uniqueVisitorsPercentChange ?? null,
    newVisitors: day.newVisitors ?? 0,
    topSources: day.topSources ?? [],
    topPaths: day.topPaths ?? [],
    devices: day.devices ?? { mobile: 0, desktop: 0, unknown: 0 },
  };
}

function earningsSourceLabel(
  source: NonNullable<AdminPlatformPulse["earnings"]>["source"]
): string {
  if (source === "stripe") return "Stripe live MRR";
  if (source === "billing_table") return "From specialist_billing (Stripe sync)";
  return "Stripe live MRR";
}

interface CalendarCell {
  date: string;
  views: number | null;
  clicks: number | null;
}

function spikeDates(
  days: readonly { date: string; value: number | null }[]
): Set<string> {
  const values = days
    .map((day) => day.value)
    .filter((value): value is number => value != null);
  if (values.length === 0) return new Set();
  const max = Math.max(...values);
  const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
  if (max <= 0 || max < mean * 1.5) return new Set();
  return new Set(
    days.filter((day) => day.value === max).map((day) => day.date)
  );
}

function barPercent(value: number | null, max: number): number {
  if (value == null || value <= 0 || max <= 0) return 0;
  return Math.max(14, Math.round((value / max) * 100));
}

function countWord(count: number, singular: string): string {
  return `${count.toLocaleString()} ${singular}${count === 1 ? "" : "s"}`;
}

function AdminStatShimmer({
  size = "box",
}: {
  size?: "hero" | "box" | "sub" | "day";
}) {
  return (
    <span
      className={`admin-stat-shimmer admin-stat-shimmer--${size}`}
      aria-hidden
    />
  );
}

function DayCount({
  value,
  pending,
  className,
}: {
  value: number | null;
  pending: boolean;
  className: string;
}) {
  if (pending || value == null) {
    return (
      <span className={className}>
        <AdminStatShimmer size="day" />
      </span>
    );
  }
  return <span className={className}>{value.toLocaleString()}</span>;
}

function ActivityDayStrip({
  days,
  onSelect,
}: {
  days: readonly CalendarCell[];
  onSelect: (date: string) => void;
}) {
  const stripRef = useRef<HTMLOListElement>(null);
  const maxViews = Math.max(...days.map((day) => day.views ?? 0), 0);
  const viewSpikes = spikeDates(
    days.map((day) => ({ date: day.date, value: day.views }))
  );
  const clickSpikes = spikeDates(
    days.map((day) => ({ date: day.date, value: day.clicks }))
  );

  useEffect(() => {
    const node = stripRef.current;
    if (!node) return;
    node.scrollLeft = node.scrollWidth;
  }, [days]);

  return (
    <div className="admin-day-calendar">
      <div className="admin-day-legend">
        <span className="admin-day-legend__item">
          <i className="admin-day-legend__swatch admin-day-legend__swatch--views" />
          Views
        </span>
        <span className="admin-day-legend__item" title="Contact and booking clicks">
          <i className="admin-day-legend__swatch admin-day-legend__swatch--clicks" />
          Clicks
        </span>
        <span className="admin-day-legend__note">Contact and booking</span>
      </div>
      <ol ref={stripRef} className="admin-day-strip" aria-label="Last 10 days, oldest to today">
        {days.map((day, index) => {
          const parts = formatActivityDay(day.date);
          const previous = index > 0 ? formatActivityDay(days[index - 1].date) : null;
          const showMonth = !previous || previous.month !== parts.month;
          const isToday = index === days.length - 1;
          const views = day.views;
          const clicks = day.clicks;
          const pending = views == null || clicks == null;
          const label = pending
            ? `${isToday ? "Today, " : ""}${parts.weekday}, ${parts.month} ${parts.day}. Loading.`
            : `${isToday ? "Today, " : ""}${parts.weekday}, ${parts.month} ${parts.day}. ${countWord(views, "view")}, ${countWord(clicks, "click")}. Show this day's breakdown.`;

          return (
            <li key={day.date}>
              <button
                type="button"
                className={cn(
                  "admin-day",
                  isToday && "admin-day--today",
                  viewSpikes.has(day.date) && "admin-day--peak",
                  clickSpikes.has(day.date) && "admin-day--click-spike"
                )}
                aria-current={isToday ? "date" : undefined}
                aria-label={label}
                disabled={pending}
                onClick={() => onSelect(day.date)}
              >
              <span
                className={cn(
                  "admin-day__month",
                  !showMonth && "admin-day__month--quiet"
                )}
                aria-hidden={!showMonth}
              >
                {parts.month}
              </span>
              <span className="admin-day__weekday">
                {isToday ? "Today" : parts.weekday}
              </span>
              <span className="admin-day__num">{parts.day}</span>
              <span className="admin-day__bar-track" aria-hidden>
                <span
                  className={cn(
                    "admin-day__bar",
                    pending && "admin-day__bar--pending"
                  )}
                  style={
                    pending
                      ? undefined
                      : { height: `${barPercent(views, maxViews)}%` }
                  }
                />
              </span>
              <DayCount
                className="admin-day__views"
                value={views}
                pending={pending}
              />
              <DayCount
                className="admin-day__clicks"
                value={clicks}
                pending={pending}
              />
              </button>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

const WEEKDAY_LABELS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;

function weekdayIndex(dateKey: string): number {
  const [year, month, day] = dateKey.split("-").map(Number);
  return new Date(Date.UTC(year, (month ?? 1) - 1, day ?? 1)).getUTCDay();
}

function ActivityMonthCalendar({
  days,
  onSelect,
}: {
  days: readonly CalendarCell[];
  onSelect: (date: string) => void;
}) {
  const maxViews = Math.max(...days.map((day) => day.views ?? 0), 0);
  const viewSpikes = spikeDates(
    days.map((day) => ({ date: day.date, value: day.views }))
  );
  const clickSpikes = spikeDates(
    days.map((day) => ({ date: day.date, value: day.clicks }))
  );
  const lead = days[0] ? weekdayIndex(days[0].date) : 0;
  const cells: Array<CalendarCell | null> = [
    ...Array.from({ length: lead }, () => null),
    ...days,
  ];

  return (
    <div className="admin-day-calendar">
      <div className="admin-day-legend">
        <span className="admin-day-legend__item">
          <i className="admin-day-legend__swatch admin-day-legend__swatch--views" />
          Views
        </span>
        <span className="admin-day-legend__item" title="Contact and booking clicks">
          <i className="admin-day-legend__swatch admin-day-legend__swatch--clicks" />
          Clicks
        </span>
        <span className="admin-day-legend__note">Contact and booking</span>
      </div>
      <div className="admin-month" role="group" aria-label="Last 30 days">
        {WEEKDAY_LABELS.map((label) => (
          <span key={label} className="admin-month__weekday" aria-hidden>
            {label}
          </span>
        ))}
        {cells.map((day, index) => {
          if (!day) {
            return <span key={`blank-${index}`} className="admin-month__blank" />;
          }
          const parts = formatActivityDay(day.date);
          const previousIndex = days.findIndex((item) => item.date === day.date) - 1;
          const previous =
            previousIndex >= 0 ? formatActivityDay(days[previousIndex].date) : null;
          const showMonth = !previous || previous.month !== parts.month;
          const isToday = day.date === days[days.length - 1]?.date;
          const views = day.views;
          const clicks = day.clicks;
          const pending = views == null || clicks == null;
          const label = pending
            ? `${isToday ? "Today, " : ""}${parts.weekday}, ${parts.month} ${parts.day}. Loading.`
            : `${isToday ? "Today, " : ""}${parts.weekday}, ${parts.month} ${parts.day}. ${countWord(views, "view")}, ${countWord(clicks, "click")}. Show this day's breakdown.`;

          return (
            <button
              key={day.date}
              type="button"
              className={cn(
                "admin-day",
                "admin-day--month",
                isToday && "admin-day--today",
                viewSpikes.has(day.date) && "admin-day--peak",
                clickSpikes.has(day.date) && "admin-day--click-spike"
              )}
              aria-current={isToday ? "date" : undefined}
              aria-label={label}
              disabled={pending}
              onClick={() => onSelect(day.date)}
            >
              <span
                className={cn(
                  "admin-day__month",
                  !isToday && !showMonth && "admin-day__month--quiet"
                )}
              >
                {isToday ? "Today" : parts.month}
              </span>
              <span className="admin-day__num">{parts.day}</span>
              <span className="admin-day__bar-track" aria-hidden>
                <span
                  className={cn(
                    "admin-day__bar",
                    pending && "admin-day__bar--pending"
                  )}
                  style={
                    pending
                      ? undefined
                      : { height: `${barPercent(views, maxViews)}%` }
                  }
                />
              </span>
              <DayCount
                className="admin-day__views"
                value={views}
                pending={pending}
              />
              <DayCount
                className="admin-day__clicks"
                value={clicks}
                pending={pending}
              />
            </button>
          );
        })}
      </div>
    </div>
  );
}

function TrafficDeepPanel({
  open,
  onClose,
  traffic,
  eyebrow = "Last 7 days",
  title = "Traffic deep dive",
  comparePeriod = "week",
  comparePhrase,
  clicks = null,
  range,
  onRangeChange,
  loading = false,
  error = false,
}: {
  open: boolean;
  onClose: () => void;
  traffic: AdminTrafficWeek | null;
  eyebrow?: string;
  title?: string;
  comparePeriod?: "week" | "day";
  /** e.g. "7 days" — used by the full-analytics range switch */
  comparePhrase?: string;
  clicks?: {
    contact: number;
    booking: number;
    surfaces: Array<{ surface: string; count: number }>;
  } | null;
  range?: AdminTrafficRangeDays;
  onRangeChange?: (days: AdminTrafficRangeDays) => void;
  loading?: boolean;
  error?: boolean;
}) {
  useBlockingModalOpen(open);
  const titleId = useId();
  const rangeGlideId = useGlidePillId();
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    closeRef.current?.focus();
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  const chartSegments = useMemo(
    () =>
      (traffic?.topSources ?? []).slice(0, 5).map((row, index) => ({
        id: row.source,
        label: row.source,
        value: row.views,
        color: SOURCE_COLORS[index] ?? SOURCE_COLORS[0],
      })),
    [traffic]
  );

  const deviceTotal = traffic
    ? traffic.devices.mobile +
        traffic.devices.desktop +
        traffic.devices.unknown || 1
    : 1;

  function changeDetail(percent: number | null): string {
    if (comparePhrase) return rangeChangeLabel(percent, comparePhrase);
    return periodChangeLabel(percent, comparePeriod);
  }

  if (!open || typeof document === "undefined") return null;

  const sheet = (
    <div
      className="admin-traffic-popover"
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
    >
      <button
        type="button"
        className="admin-traffic-popover__backdrop"
        aria-label="Close traffic panel"
        onClick={onClose}
      />
      <div
        className="admin-traffic-popover__panel admin-traffic-popover__panel--deep"
        aria-busy={loading || undefined}
      >
        <header className="admin-traffic-popover__header">
          <div>
            <p className="admin-traffic-popover__eyebrow">{eyebrow}</p>
            <h3 id={titleId} className="admin-traffic-popover__title">
              {title}
            </h3>
          </div>
          <div className="admin-traffic-popover__actions">
            {onRangeChange && range ? (
              <div className="admin-traffic-range" role="tablist" aria-label="Date range">
                {TRAFFIC_RANGES.map((days) => (
                  <button
                    key={days}
                    type="button"
                    role="tab"
                    aria-selected={range === days}
                    className={cn(
                      "admin-traffic-range__option smoac-control",
                      range === days && "is-selected"
                    )}
                    onClick={() => onRangeChange(days)}
                  >
                    {range === days ? (
                      <GlidePill
                        groupId={rangeGlideId}
                        className="admin-traffic-range__pill"
                      />
                    ) : null}
                    <span className="admin-traffic-range__label">
                      {days} days
                    </span>
                  </button>
                ))}
              </div>
            ) : null}
            <button
              ref={closeRef}
              type="button"
              className="admin-btn smoac-control"
              onClick={onClose}
            >
              Close
            </button>
          </div>
        </header>

        {!traffic && error ? (
          <p className="admin-empty">Couldn’t load this range.</p>
        ) : !traffic && loading ? (
          <div className="admin-traffic-deep__stats" aria-busy="true">
            {["Views", "Unique", "New visitors", "Contact", "Booking"].map(
              (label) => (
                <div key={label} className="admin-traffic-deep__stat">
                  <span className="admin-traffic-deep__stat-label">{label}</span>
                  <AdminStatShimmer size="box" />
                  <AdminStatShimmer size="sub" />
                </div>
              )
            )}
          </div>
        ) : !traffic ? (
          <p className="admin-empty">No traffic for this range yet.</p>
        ) : (
        <div>
        <div className="admin-traffic-deep__stats">
          <div className="admin-traffic-deep__stat">
            <span className="admin-traffic-deep__stat-label">Views</span>
            <span className="admin-traffic-deep__stat-value">
              {traffic.views.toLocaleString()}
            </span>
            <span className="admin-traffic-deep__stat-detail">
              {changeDetail(traffic.viewsPercentChange)}
            </span>
          </div>
          <div className="admin-traffic-deep__stat">
            <span className="admin-traffic-deep__stat-label">Unique</span>
            <span className="admin-traffic-deep__stat-value">
              {traffic.uniqueVisitors.toLocaleString()}
            </span>
            <span className="admin-traffic-deep__stat-detail">
              {changeDetail(traffic.uniqueVisitorsPercentChange)}
            </span>
          </div>
          <div className="admin-traffic-deep__stat">
            <span className="admin-traffic-deep__stat-label">New visitors</span>
            <span className="admin-traffic-deep__stat-value">
              {traffic.newVisitors.toLocaleString()}
            </span>
            <span className="admin-traffic-deep__stat-detail">First visit</span>
          </div>
          {clicks ? (
            <>
              <div className="admin-traffic-deep__stat">
                <span className="admin-traffic-deep__stat-label">Contact</span>
                <span className="admin-traffic-deep__stat-value">
                  {clicks.contact.toLocaleString()}
                </span>
                <span className="admin-traffic-deep__stat-detail">
                  Profile clicks
                </span>
              </div>
              <div className="admin-traffic-deep__stat">
                <span className="admin-traffic-deep__stat-label">Booking</span>
                <span className="admin-traffic-deep__stat-value">
                  {clicks.booking.toLocaleString()}
                </span>
                <span className="admin-traffic-deep__stat-detail">
                  Booking clicks
                </span>
              </div>
            </>
          ) : null}
        </div>

        <div className="admin-traffic-deep__grid">
          {chartSegments.length === 0 ? (
            <p className="admin-empty admin-traffic-deep__section">
              No attributed sources yet. Direct visits and links without UTMs
              show as Direct once traffic starts flowing.
            </p>
          ) : (
            <AdminDonutChart
              title="Top sources"
              segments={chartSegments}
              centerLabel="Views"
            />
          )}

          {traffic.topSources.length > 0 ? (
            <div className="admin-traffic-deep__section">
              <h4 className="admin-traffic-deep__section-title">All sources</h4>
              <ul className="admin-traffic-deep__bars">
                {traffic.topSources.map((row) => (
                  <li key={row.source} className="admin-traffic-deep__bar-row">
                    <div className="admin-traffic-deep__bar-meta">
                      <span className="admin-traffic-deep__bar-label">
                        {row.source}
                      </span>
                      <span className="admin-traffic-deep__bar-value">
                        {row.views.toLocaleString()} · {row.sharePercent}%
                      </span>
                    </div>
                    <div
                      className="admin-traffic-deep__bar-track"
                      aria-hidden
                    >
                      <span
                        className="admin-traffic-deep__bar-fill"
                        style={{ width: `${Math.min(100, row.sharePercent)}%` }}
                      />
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          <div className="admin-traffic-deep__section">
            <h4 className="admin-traffic-deep__section-title">Devices</h4>
            <ul className="admin-traffic-deep__devices">
              {(
                [
                  ["Mobile", traffic.devices.mobile],
                  ["Desktop", traffic.devices.desktop],
                  ["Unknown", traffic.devices.unknown],
                ] as const
              )
                .filter(([, count]) => count > 0)
                .map(([label, count]) => (
                  <li key={label} className="admin-traffic-deep__device">
                    <span>{label}</span>
                    <strong>
                      {count.toLocaleString()} ·{" "}
                      {Math.round((count / deviceTotal) * 100)}%
                    </strong>
                  </li>
                ))}
              {traffic.devices.mobile +
                traffic.devices.desktop +
                traffic.devices.unknown ===
              0 ? (
                <li className="admin-empty">No device data yet.</li>
              ) : null}
            </ul>
          </div>

          {clicks && clicks.surfaces.length > 0 ? (
            <div className="admin-traffic-deep__section">
              <h4 className="admin-traffic-deep__section-title">Click surfaces</h4>
              <ul className="admin-traffic-deep__bars">
                {clicks.surfaces.map((row) => {
                  const total = Math.max(clicks.contact + clicks.booking, 1);
                  const share = Math.round((row.count / total) * 1000) / 10;
                  return (
                    <li key={row.surface} className="admin-traffic-deep__bar-row">
                      <div className="admin-traffic-deep__bar-meta">
                        <span className="admin-traffic-deep__bar-label">
                          {row.surface}
                        </span>
                        <span className="admin-traffic-deep__bar-value">
                          {row.count.toLocaleString()} · {share}%
                        </span>
                      </div>
                      <div className="admin-traffic-deep__bar-track" aria-hidden>
                        <span
                          className="admin-traffic-deep__bar-fill"
                          style={{ width: `${Math.min(100, share)}%` }}
                        />
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          ) : null}

          {traffic.topPaths.length > 0 ? (
            <div className="admin-traffic-deep__section">
              <h4 className="admin-traffic-deep__section-title">Top pages</h4>
              <ul className="admin-traffic-deep__paths">
                {traffic.topPaths.map((row) => (
                  <li key={row.path} className="admin-traffic-deep__path">
                    <code className="admin-traffic-deep__path-code">
                      {row.path}
                    </code>
                    <span>{row.views.toLocaleString()}</span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>

        <p className="admin-traffic-popover__note">
          Sources come from UTM tags and external referrers (Google, Instagram,
          ChatGPT, etc.). In-app browsers often hide referrers — use UTMs on
          share links for cleaner attribution.
        </p>
        </div>
        )}
      </div>
    </div>
  );

  return createPortal(sheet, document.body);
}

const FUNNEL_STAGE_LABELS: Record<string, string> = {
  started: "Started onboarding",
  completed: "Completed onboarding",
  profile_published: "Profile published",
  "professional-type": "Professional type",
  "full-name": "Name & gender",
  "business-name": "Business & title",
  email: "Email & password",
  phone: "Phone",
  photo: "Photo",
  "service-type": "Service type",
  location: "Location",
  street: "Facility",
  "service-area": "Service area",
  specialties: "Specialties",
  bio: "Bio",
  "training-options": "Training options",
  pricing: "Pricing",
  preview: "Preview & submit",
  "account-type": "Account type",
  "account-details": "Account details",
};

function funnelStageLabel(stage: string): string {
  return FUNNEL_STAGE_LABELS[stage] ?? stage;
}

function formatSeconds(seconds: number | null): string {
  if (seconds == null) return "—";
  if (seconds < 60) return `${Math.round(seconds)}s`;
  const minutes = Math.floor(seconds / 60);
  const rest = Math.round(seconds % 60);
  return rest > 0 ? `${minutes}m ${rest}s` : `${minutes}m`;
}

function OnboardingFunnelTable({ funnel }: { funnel: OnboardingFunnel }) {
  return (
    <div className="admin-traffic-deep__section">
      <h4 className="admin-traffic-deep__section-title">
        {funnel.user_type === "specialist" ? "Specialist" : "Consumer"}{" "}
        onboarding
      </h4>
      {funnel.started === 0 ? (
        <p className="admin-empty">No onboarding starts in this range yet.</p>
      ) : (
        <ul className="admin-traffic-deep__paths">
          {funnel.stages.map((stage) => {
            const isWorst =
              funnel.worst_drop_stage === stage.stage &&
              stage.stage !== "started";
            return (
              <li
                key={stage.stage}
                className="admin-traffic-deep__path"
                style={
                  isWorst
                    ? {
                        background: "rgba(248, 113, 113, 0.14)",
                        borderRadius: 8,
                        paddingInline: 8,
                      }
                    : undefined
                }
              >
                <code className="admin-traffic-deep__path-code">
                  {funnelStageLabel(stage.stage)}
                  {isWorst ? " — biggest drop-off" : ""}
                </code>
                <span>
                  {stage.count.toLocaleString()}
                  {stage.drop_percent != null && stage.drop_percent > 0
                    ? ` (−${stage.drop_percent.toFixed(1)}%)`
                    : ""}
                </span>
              </li>
            );
          })}
        </ul>
      )}
      {funnel.user_type === "specialist" && funnel.signup_completed > 0 ? (
        <p className="admin-traffic-popover__note">
          {funnel.signup_completed.toLocaleString()} registrations completed in
          this range.
        </p>
      ) : null}
    </div>
  );
}

/**
 * Onboarding funnel + page analytics, fed by /api/admin/product-analytics.
 * Lives at the bottom of the Overview snapshot; range pills mirror the
 * traffic deep dive's 7 / 30 / 90 day windows.
 */
function ProductAnalyticsPanel() {
  const rangeGlideId = useGlidePillId();
  const [range, setRange] = useState<AdminTrafficRangeDays>(30);
  const [report, setReport] = useState<ProductAnalyticsReport | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(false);
    void fetch(`/api/admin/product-analytics?days=${range}`, {
      credentials: "include",
    })
      .then(async (res) => {
        const body = (await res.json()) as {
          ok?: boolean;
          analytics?: ProductAnalyticsReport;
        };
        if (cancelled) return;
        if (!res.ok || !body.ok || !body.analytics) {
          setError(true);
          return;
        }
        setReport(body.analytics);
      })
      .catch(() => {
        if (!cancelled) setError(true);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [range]);

  return (
    <div className="admin-traffic-deep" aria-busy={loading || undefined}>
      <div className="admin-traffic-deep__section">
        <h4 className="admin-traffic-deep__section-title">
          Onboarding &amp; pages
        </h4>
        <div
          className="admin-traffic-range"
          role="tablist"
          aria-label="Date range"
        >
          {TRAFFIC_RANGES.map((days) => (
            <button
              key={days}
              type="button"
              role="tab"
              aria-selected={range === days}
              className={cn(
                "admin-traffic-range__option smoac-control",
                range === days && "is-selected"
              )}
              onClick={() => setRange(days)}
            >
              {range === days ? (
                <GlidePill
                  groupId={rangeGlideId}
                  className="admin-traffic-range__pill"
                />
              ) : null}
              <span className="admin-traffic-range__label">{days} days</span>
            </button>
          ))}
        </div>
      </div>

      {error ? (
        <p className="admin-empty admin-traffic-deep__section">
          Product analytics could not be loaded.
        </p>
      ) : null}

      {!error && report ? (
        <>
          {report.onboarding_funnel.map((funnel) => (
            <OnboardingFunnelTable key={funnel.user_type} funnel={funnel} />
          ))}

          <div className="admin-traffic-deep__section">
            <h4 className="admin-traffic-deep__section-title">
              Onboarding time
            </h4>
            <p className="admin-empty">
              {report.onboarding_time.completions > 0
                ? `${report.onboarding_time.completions.toLocaleString()} completions · median ${formatSeconds(report.onboarding_time.median_seconds)} · average ${formatSeconds(report.onboarding_time.avg_seconds)}`
                : "No completed onboardings in this range yet."}
            </p>
          </div>

          {report.top_pages.length > 0 ? (
            <div className="admin-traffic-deep__section">
              <h4 className="admin-traffic-deep__section-title">Top pages</h4>
              <ul className="admin-traffic-deep__paths">
                {report.top_pages.map((row) => (
                  <li key={row.path} className="admin-traffic-deep__path">
                    <code className="admin-traffic-deep__path-code">
                      {row.path}
                    </code>
                    <span>
                      {row.views.toLocaleString()} views ·{" "}
                      {row.unique_sessions.toLocaleString()} sessions
                      {row.avg_time_on_page_seconds != null
                        ? ` · avg ${formatSeconds(row.avg_time_on_page_seconds)}`
                        : ""}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {report.top_exit_pages.length > 0 ? (
            <div className="admin-traffic-deep__section">
              <h4 className="admin-traffic-deep__section-title">
                Top exit pages
              </h4>
              <ul className="admin-traffic-deep__paths">
                {report.top_exit_pages.map((row) => (
                  <li key={row.path} className="admin-traffic-deep__path">
                    <code className="admin-traffic-deep__path-code">
                      {row.path}
                    </code>
                    <span>
                      {row.exits.toLocaleString()} exits
                      {row.exit_rate != null
                        ? ` · ${row.exit_rate.toFixed(1)}% exit rate`
                        : ""}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </>
      ) : null}

      {!error && !report && loading ? (
        <p className="admin-empty admin-traffic-deep__section">
          Loading product analytics…
        </p>
      ) : null}
    </div>
  );
}

/**
 * Luxury dark SMOAC Executive Snapshot Overview.
 * Matches exact high-end aesthetic from reference design.
 */
export function AdminExecutiveRevenueSnapshot({
  refreshKey,
  pulse: pulseProp,
  onOpenSection,
}: AdminExecutiveRevenueSnapshotProps) {
  const [internalPulse, setInternalPulse] = useState<AdminPlatformPulse | null>(null);
  const [specialistBump, setSpecialistBump] = useState(false);
  const [trafficOpen, setTrafficOpen] = useState(false);
  const [trafficRange, setTrafficRange] = useState<AdminTrafficRangeDays>(7);
  const [rangeTraffic, setRangeTraffic] = useState<AdminTrafficRange | null>(null);
  const [rangeLoading, setRangeLoading] = useState(false);
  const [rangeError, setRangeError] = useState(false);
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [calendarSpan, setCalendarSpan] = useState<
    typeof ADMIN_CALENDAR_DAYS | typeof ADMIN_CALENDAR_MONTH_DAYS
  >(ADMIN_CALENDAR_DAYS);
  const calendarGlideId = useGlidePillId();
  const [spanMenuOpen, setSpanMenuOpen] = useState(false);
  const [monthActivity, setMonthActivity] = useState<AdminActivityCalendar | null>(null);
  const [monthLoading, setMonthLoading] = useState(false);
  const [monthError, setMonthError] = useState(false);
  const previousSpecialistTotal = useRef<number | null>(null);

  useEffect(() => {
    if (pulseProp !== undefined) return;
    let cancelled = false;
    void fetch("/api/admin/platform-pulse", { credentials: "include" })
      .then((res) => res.json())
      .then((body: { ok?: boolean; pulse?: AdminPlatformPulse }) => {
        if (cancelled || !body?.ok || !body.pulse) return;
        const result = body.pulse;
        setInternalPulse(result);
        if (result.dataSource === "live") {
          const prev = previousSpecialistTotal.current;
          if (prev != null && result.specialists.total > prev) {
            setSpecialistBump(true);
            window.setTimeout(() => setSpecialistBump(false), 1400);
          }
          previousSpecialistTotal.current = result.specialists.total;
        }
      })
      .catch(() => {
        if (!cancelled) setInternalPulse(null);
      });
    return () => {
      cancelled = true;
    };
  }, [refreshKey, pulseProp]);

  useEffect(() => {
    if (!trafficOpen) return;
    let cancelled = false;
    setRangeLoading(true);
    setRangeError(false);
    void fetch(`/api/admin/traffic-range?days=${trafficRange}`, {
      credentials: "include",
    })
      .then(async (res) => {
        const body = (await res.json()) as {
          ok?: boolean;
          traffic?: AdminTrafficRange;
        };
        if (cancelled) return;
        if (!res.ok || !body.ok || !body.traffic) {
          setRangeError(true);
          return;
        }
        setRangeTraffic(body.traffic);
      })
      .catch(() => {
        if (!cancelled) setRangeError(true);
      })
      .finally(() => {
        if (!cancelled) setRangeLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [trafficOpen, trafficRange]);

  useEffect(() => {
    if (calendarSpan !== ADMIN_CALENDAR_MONTH_DAYS) return;
    let cancelled = false;
    setMonthLoading(true);
    setMonthError(false);
    void fetch(
      `/api/admin/activity-calendar?days=${ADMIN_CALENDAR_MONTH_DAYS}`,
      { credentials: "include" }
    )
      .then(async (res) => {
        const body = (await res.json()) as {
          ok?: boolean;
          activity?: AdminActivityCalendar;
        };
        if (cancelled) return;
        if (
          !res.ok ||
          !body.ok ||
          !body.activity ||
          body.activity.days.length !== ADMIN_CALENDAR_MONTH_DAYS
        ) {
          setMonthError(true);
          return;
        }
        setMonthActivity(body.activity);
      })
      .catch(() => {
        if (!cancelled) setMonthError(true);
      })
      .finally(() => {
        if (!cancelled) setMonthLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [calendarSpan]);

  const pulse = pulseProp !== undefined ? pulseProp : internalPulse;
  const live = pulse?.dataSource === "live" ? pulse : null;
  const traffic = live?.traffic ?? null;
  const earnings = live?.earnings ?? null;
  const activity: AdminActivityCalendar | null = live?.activity ?? null;
  const shownActivity =
    calendarSpan === ADMIN_CALENDAR_MONTH_DAYS ? monthActivity : activity;

  // Values with graceful fallbacks
  const specialistCount = live ? live.specialists.total : 2;
  const specialistSub = live
    ? weeklyChangeLabel(live.specialists)
    : "+0 this week / 0.0%";

  const clientCount = live ? live.clients.total : 2;
  const clientSub = live
    ? clientWeeklyChangeLabel(live.clients)
    : "+2 this week";

  const pendingCount = live ? live.pendingApplications : 1;

  const calendarLoading =
    calendarSpan === ADMIN_CALENDAR_MONTH_DAYS
      ? !monthError && monthActivity == null
      : activity == null && traffic == null;
  const viewsCount =
    calendarSpan === ADMIN_CALENDAR_MONTH_DAYS
      ? (monthActivity?.views ?? null)
      : (activity?.views ?? (traffic ? traffic.views : null));
  const clicksCount = shownActivity?.clicks ?? null;
  const uniqueCount =
    calendarSpan === ADMIN_CALENDAR_MONTH_DAYS
      ? (monthActivity?.uniqueVisitors ?? null)
      : (activity?.uniqueVisitors ??
        (traffic ? traffic.uniqueVisitors : null));
  const viewsDeltaLabel =
    calendarSpan === ADMIN_CALENDAR_MONTH_DAYS
      ? monthActivity
        ? activityChangeLabel(monthActivity.viewsPercentChange, calendarSpan)
        : null
      : activity
        ? activityChangeLabel(activity.viewsPercentChange, calendarSpan)
        : traffic && traffic.viewsPercentChange != null
          ? trafficChangeLabel(traffic.viewsPercentChange)
          : null;
  const viewsDeltaTone =
    shownActivity == null
      ? "up"
      : shownActivity.viewsPercentChange == null
        ? "neutral"
        : shownActivity.viewsPercentChange < 0
          ? "down"
          : "up";

  const stripeMrrFormatted = earnings
    ? formatBillingCents(earnings.subscriberRevenueCents, { decimals: 0 })
    : "$0";

  const stripeMrrSubtitle = earnings
    ? `${earnings.paidSubscriberCount} paying customers / ${earningsSourceLabel(earnings.source)}`
    : "0 paying customers / Stripe live MRR";

  const adSpendFormatted = earnings
    ? formatBillingCents(earnings.adRevenueCents, { decimals: 0 })
    : "$0";

  const adSpendSubtitle =
    earnings?.source === "stripe"
      ? "Included in Stripe MRR above / Owner revenue for detail"
      : earnings
        ? `Boost add-ons / ${earnings.periodLabel}`
        : "Included in Stripe MRR above / Owner revenue for detail";

  const calendarDays = useMemo<CalendarCell[]>(() => {
    if (shownActivity) {
      return shownActivity.days.map((day) => ({
        date: day.date,
        views: day.views,
        clicks: day.clicks,
      }));
    }
    return listDayKeys(new Date(), calendarSpan).map((date) => ({
      date,
      views: null,
      clicks: null,
    }));
  }, [shownActivity, calendarSpan]);

  const selectedDay =
    shownActivity?.days.find((day) => day.date === selectedDate) ?? null;
  const selectedParts = selectedDay ? formatActivityDay(selectedDay.date) : null;
  const selectedIsToday =
    selectedDay != null &&
    selectedDay.date === shownActivity?.days[shownActivity.days.length - 1]?.date;

  function selectCalendarSpan(
    next: typeof ADMIN_CALENDAR_DAYS | typeof ADMIN_CALENDAR_MONTH_DAYS
  ) {
    setCalendarSpan(next);
    setSpanMenuOpen(true);
    setSelectedDate(null);
    setTrafficOpen(false);
  }

  return (
    <section className="admin-exec-overview" aria-label="Platform snapshot">
      {/* Top Section Header */}
      <div className="admin-exec-overview__head">
        <div className="admin-exec-overview__eyebrow-row">
          <span className="admin-exec-overview__eyebrow">SNAPSHOT</span>
          {live ? (
            <span className="admin-exec-overview__live-badge">
              <span className="admin-exec-overview__live-dot" />
              LIVE
            </span>
          ) : (
            <span className="admin-exec-overview__live-badge admin-exec-overview__live-badge--connecting">
              <span className="admin-exec-overview__live-dot" />
              CONNECTING
            </span>
          )}
        </div>
        <h1 className="admin-exec-overview__title">Platform overview</h1>
        <p className="admin-exec-overview__subtitle">
          Real-time pulse of your marketplace.
        </p>
      </div>

      {/* Row 1: Three Metric Cards (3-Column Grid) */}
      <div className="admin-exec-overview__row-top">
        {/* Specialists Card */}
        <button
          type="button"
          className="admin-exec-card admin-exec-card--link smoac-control"
          onClick={() => onOpenSection?.("specialists")}
        >
          <div className="admin-exec-card__top">
            <div className="admin-exec-card__icon-wrap admin-exec-card__icon-wrap--purple">
              <svg
                className="admin-exec-card__icon"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
                <circle cx="9" cy="7" r="4" />
                <path d="M22 21v-2a4 4 0 0 0-3-3.87" />
                <path d="M16 3.13a4 4 0 0 1 0 7.75" />
              </svg>
            </div>
            <span className="admin-exec-card__label">SPECIALISTS</span>
          </div>
          <div className="admin-exec-card__body">
            {live ? (
              <span
                className={cn(
                  "admin-exec-card__stat",
                  specialistBump && "admin-exec-card__stat--bump"
                )}
              >
                {specialistCount}
              </span>
            ) : (
              <AdminStatShimmer size="hero" />
            )}
            {live ? (
              <span className="admin-exec-card__subtext">{specialistSub}</span>
            ) : (
              <AdminStatShimmer size="sub" />
            )}
          </div>
        </button>

        {/* Clients Card */}
        <button
          type="button"
          className="admin-exec-card admin-exec-card--link smoac-control"
          onClick={() => onOpenSection?.("clients")}
        >
          <div className="admin-exec-card__top">
            <div className="admin-exec-card__icon-wrap admin-exec-card__icon-wrap--purple">
              <svg
                className="admin-exec-card__icon"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2" />
                <circle cx="12" cy="7" r="4" />
              </svg>
            </div>
            <span className="admin-exec-card__label">CLIENTS</span>
          </div>
          <div className="admin-exec-card__body">
            {live ? (
              <span className="admin-exec-card__stat">{clientCount}</span>
            ) : (
              <AdminStatShimmer size="hero" />
            )}
            {live ? (
              <span className="admin-exec-card__subtext admin-exec-card__subtext--emerald">
                {clientSub}
              </span>
            ) : (
              <AdminStatShimmer size="sub" />
            )}
          </div>
        </button>

        {/* Pending Card */}
        <button
          type="button"
          className="admin-exec-card admin-exec-card--link smoac-control"
          onClick={() => onOpenSection?.("applications")}
        >
          <div className="admin-exec-card__top">
            <div className="admin-exec-card__icon-wrap admin-exec-card__icon-wrap--purple">
              <svg
                className="admin-exec-card__icon"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                <polyline points="14 2 14 8 20 8" />
                <line x1="16" y1="13" x2="8" y2="13" />
                <line x1="16" y1="17" x2="8" y2="17" />
                <polyline points="10 9 9 9 8 9" />
              </svg>
            </div>
            <span className="admin-exec-card__label">PENDING</span>
          </div>
          <div className="admin-exec-card__body">
            {live ? (
              <span className="admin-exec-card__stat">{pendingCount}</span>
            ) : (
              <AdminStatShimmer size="hero" />
            )}
            {live ? (
              <span className="admin-exec-card__subtext admin-exec-card__subtext--amber">
                Needs review
              </span>
            ) : (
              <AdminStatShimmer size="sub" />
            )}
          </div>
        </button>
      </div>

      {/* Row 2: Ten calendar days of views and clicks */}
      <article className="admin-exec-chart-card">
        <div className="admin-exec-chart-card__header">
          <div className="admin-exec-chart-card__title-group">
            <div className="admin-exec-card__icon-wrap admin-exec-card__icon-wrap--purple">
              <svg
                className="admin-exec-card__icon"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                <circle cx="12" cy="12" r="3" />
              </svg>
            </div>
            <span className="admin-exec-card__label">
              LAST {calendarSpan} DAYS
            </span>
          </div>

          <div className="admin-exec-chart-card__controls">
            {spanMenuOpen ? (
              <div
                className="admin-traffic-range"
                role="group"
                aria-label="Calendar length"
              >
                <button
                  type="button"
                  className={cn(
                    "admin-traffic-range__option",
                    calendarSpan === ADMIN_CALENDAR_DAYS && "is-selected"
                  )}
                  aria-pressed={calendarSpan === ADMIN_CALENDAR_DAYS}
                  onClick={() => selectCalendarSpan(ADMIN_CALENDAR_DAYS)}
                >
                  {calendarSpan === ADMIN_CALENDAR_DAYS ? (
                    <GlidePill
                      groupId={calendarGlideId}
                      className="admin-traffic-range__pill"
                    />
                  ) : null}
                  <span className="admin-traffic-range__label">10 days</span>
                </button>
                <button
                  type="button"
                  className={cn(
                    "admin-traffic-range__option",
                    calendarSpan === ADMIN_CALENDAR_MONTH_DAYS && "is-selected"
                  )}
                  aria-pressed={calendarSpan === ADMIN_CALENDAR_MONTH_DAYS}
                  onClick={() => selectCalendarSpan(ADMIN_CALENDAR_MONTH_DAYS)}
                >
                  {calendarSpan === ADMIN_CALENDAR_MONTH_DAYS ? (
                    <GlidePill
                      groupId={calendarGlideId}
                      className="admin-traffic-range__pill"
                    />
                  ) : null}
                  <span className="admin-traffic-range__label">30 days</span>
                </button>
              </div>
            ) : (
              <button
                type="button"
                className="admin-exec-chart-card__range"
                aria-expanded={false}
                aria-haspopup="true"
                onClick={() => setSpanMenuOpen(true)}
              >
                10 days
              </button>
            )}
          </div>
        </div>

        <div
          className="admin-exec-chart-card__metric-boxes"
          aria-busy={calendarLoading}
        >
          <div className="admin-exec-metric-box">
            <span className="admin-exec-metric-box__label">Views</span>
            {calendarLoading ? (
              <AdminStatShimmer size="box" />
            ) : (
              <span className="admin-exec-metric-box__value">
                {(viewsCount ?? 0).toLocaleString()}
              </span>
            )}
            {calendarLoading ? (
              <AdminStatShimmer size="sub" />
            ) : viewsDeltaLabel ? (
              <span
                className={cn(
                  "admin-exec-chart-card__delta-badge",
                  viewsDeltaTone === "down" &&
                    "admin-exec-chart-card__delta-badge--down",
                  viewsDeltaTone === "neutral" &&
                    "admin-exec-chart-card__delta-badge--neutral"
                )}
              >
                {viewsDeltaLabel}
              </span>
            ) : (
              <span className="admin-exec-metric-box__detail">
                Last {calendarSpan} days
              </span>
            )}
          </div>
          <div className="admin-exec-metric-box">
            <span className="admin-exec-metric-box__label">Clicks</span>
            {calendarLoading ? (
              <AdminStatShimmer size="box" />
            ) : (
              <span className="admin-exec-metric-box__value">
                {(clicksCount ?? 0).toLocaleString()}
              </span>
            )}
            {calendarLoading ? (
              <AdminStatShimmer size="sub" />
            ) : (
              <span className="admin-exec-metric-box__detail">
                Contact and booking
              </span>
            )}
          </div>
          <div className="admin-exec-metric-box">
            <span className="admin-exec-metric-box__label">Unique visitors</span>
            {calendarLoading ? (
              <AdminStatShimmer size="box" />
            ) : (
              <span className="admin-exec-metric-box__value">
                {(uniqueCount ?? 0).toLocaleString()}
              </span>
            )}
            {calendarLoading ? (
              <AdminStatShimmer size="sub" />
            ) : (
              <span className="admin-exec-metric-box__detail">
                {monthError && calendarSpan === ADMIN_CALENDAR_MONTH_DAYS
                  ? "Couldn’t load 30 days"
                  : "Distinct people"}
              </span>
            )}
          </div>
        </div>

        {calendarSpan === ADMIN_CALENDAR_MONTH_DAYS ? (
          <ActivityMonthCalendar
            days={calendarDays}
            onSelect={(date) => {
              setTrafficOpen(false);
              setSelectedDate(date);
            }}
          />
        ) : (
          <ActivityDayStrip
            days={calendarDays}
            onSelect={(date) => {
              setTrafficOpen(false);
              setSelectedDate(date);
            }}
          />
        )}

        {/* Card Footer Link */}
        <div className="admin-exec-chart-card__footer">
          <button
            type="button"
            className="admin-exec-chart-card__analytics-link"
            onClick={() => {
              setSelectedDate(null);
              setTrafficOpen(true);
            }}
          >
            <span>View full analytics</span>
            <span aria-hidden="true">→</span>
          </button>
        </div>
      </article>

      {/* Row 3: Two Bottom Metric Cards (2-Column Grid) */}
      <div className="admin-exec-overview__row-bottom">
        {/* Stripe MRR Card */}
        <article className="admin-exec-card admin-exec-card--bottom">
          <div className="admin-exec-card__top">
            <div className="admin-exec-card__icon-wrap admin-exec-card__icon-wrap--green">
              <svg
                className="admin-exec-card__icon"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <circle cx="12" cy="12" r="9" />
                <path d="M12 7v10" />
                <path d="M15 9.5a2.5 2.5 0 0 0-5 0c0 2 3 2 3 4a2.5 2.5 0 0 1-5 0" />
              </svg>
            </div>
            <span className="admin-exec-card__label">STRIPE MRR</span>
          </div>
          <div className="admin-exec-card__body">
            {live ? (
              <span className="admin-exec-card__stat">{stripeMrrFormatted}</span>
            ) : (
              <AdminStatShimmer size="hero" />
            )}
            {live ? (
              <span className="admin-exec-card__subtext">{stripeMrrSubtitle}</span>
            ) : (
              <AdminStatShimmer size="sub" />
            )}
          </div>
        </article>

        {/* Ad Spend (Billing) Card */}
        <article className="admin-exec-card admin-exec-card--bottom">
          <div className="admin-exec-card__top">
            <div className="admin-exec-card__icon-wrap admin-exec-card__icon-wrap--amber">
              <svg
                className="admin-exec-card__icon"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z" />
                <polyline points="3.27 6.96 12 12.01 20.73 6.96" />
                <line x1="12" y1="22.08" x2="12" y2="12" />
              </svg>
            </div>
            <span className="admin-exec-card__label">AD SPEND (BILLING)</span>
          </div>
          <div className="admin-exec-card__body">
            {live ? (
              <span className="admin-exec-card__stat">{adSpendFormatted}</span>
            ) : (
              <AdminStatShimmer size="hero" />
            )}
            {live ? (
              <span className="admin-exec-card__subtext">{adSpendSubtitle}</span>
            ) : (
              <AdminStatShimmer size="sub" />
            )}
          </div>
        </article>
      </div>

      <ProductAnalyticsPanel />

      <TrafficDeepPanel
        open={trafficOpen}
        onClose={() => setTrafficOpen(false)}
        eyebrow={`Last ${trafficRange} days`}
        title="Traffic deep dive"
        comparePhrase={`${trafficRange} days`}
        range={trafficRange}
        onRangeChange={setTrafficRange}
        loading={rangeLoading || rangeTraffic?.days !== trafficRange}
        error={rangeError && rangeTraffic?.days !== trafficRange}
        traffic={rangeTraffic?.days === trafficRange ? rangeTraffic : null}
        clicks={
          rangeTraffic?.days === trafficRange
            ? {
                contact: rangeTraffic.contactClicks,
                booking: rangeTraffic.bookingClicks,
                surfaces: rangeTraffic.topSurfaces,
              }
            : null
        }
      />

      {selectedDay && selectedParts ? (
        <TrafficDeepPanel
          open
          onClose={() => setSelectedDate(null)}
          eyebrow={
            selectedIsToday
              ? `Today · ${selectedParts.month} ${selectedParts.day}`
              : `${selectedParts.weekday}, ${selectedParts.month} ${selectedParts.day}`
          }
          title="Day breakdown"
          comparePeriod="day"
          traffic={dayAsTraffic(selectedDay)}
          clicks={{
            contact: selectedDay.contactClicks ?? 0,
            booking: selectedDay.bookingClicks ?? 0,
            surfaces: selectedDay.topSurfaces ?? [],
          }}
        />
      ) : null}
    </section>
  );
}

