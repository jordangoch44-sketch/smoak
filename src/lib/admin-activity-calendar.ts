/**
 * Admin overview calendar: Pacific days, oldest first, today last.
 * Views are site page views. Clicks are contact and booking clicks.
 */

import {
  calendarDayKey,
  countByDay,
  listDayKeys,
  shiftDayKey,
  zonedDayStart,
} from "@/lib/specialist-analytics-series";
import type {
  AdminActivityCalendar,
  AdminDailyActivity,
  AdminTrafficDeviceSplit,
  AdminTrafficPath,
  AdminTrafficSource,
} from "@/types/admin-platform-pulse";

export const ADMIN_CALENDAR_DAYS = 10;

/** Month view on the overview calendar. Fetched when that span is opened. */
export const ADMIN_CALENDAR_MONTH_DAYS = 30;

/** Current window plus the prior window, so the card can compare equal spans. */
export const ADMIN_ACTIVITY_LOOKBACK_DAYS = ADMIN_CALENDAR_DAYS * 2;

export interface AdminActivityVisit {
  occurredAt: string;
  visitorKey: string;
  source?: string;
  path?: string;
  device?: string | null;
  isNewVisitor?: boolean;
}

export interface AdminActivityClick {
  occurredAt: string;
  kind: "contact" | "booking";
  surface?: string | null;
}

const WEEKDAY_FORMAT = new Intl.DateTimeFormat("en-US", {
  weekday: "short",
  timeZone: "UTC",
});

const MONTH_FORMAT = new Intl.DateTimeFormat("en-US", {
  month: "short",
  timeZone: "UTC",
});

/**
 * Start of the oldest day needed to compare this window with the one before it.
 * The default span is the ten-day overview, which reads twenty Pacific days.
 */
export function activityRangeStartIso(
  now: Date,
  days = ADMIN_CALENDAR_DAYS
): string {
  const span = days > 0 ? Math.floor(days) : ADMIN_CALENDAR_DAYS;
  const endKey = calendarDayKey(now);
  const startKey = shiftDayKey(endKey, -(span * 2 - 1));
  return zonedDayStart(startKey).toISOString();
}

export function formatActivityDay(dateKey: string): {
  weekday: string;
  month: string;
  day: number;
} {
  const [year, month, day] = dateKey.split("-").map(Number);
  const utc = new Date(Date.UTC(year, (month ?? 1) - 1, day ?? 1));
  return {
    weekday: WEEKDAY_FORMAT.format(utc),
    month: MONTH_FORMAT.format(utc),
    day: day ?? 1,
  };
}

function sumValues(points: readonly { value: number }[]): number {
  return points.reduce((total, point) => total + point.value, 0);
}

function percentChange(current: number, baseline: number): number | null {
  if (baseline <= 0) return null;
  return ((current - baseline) / baseline) * 100;
}

interface DayBucket {
  views: number;
  visitors: Set<string>;
  newVisitors: number;
  contactClicks: number;
  bookingClicks: number;
  sources: Map<string, number>;
  paths: Map<string, number>;
  devices: AdminTrafficDeviceSplit;
  surfaces: Map<string, number>;
}

function emptyBucket(): DayBucket {
  return {
    views: 0,
    visitors: new Set(),
    newVisitors: 0,
    contactClicks: 0,
    bookingClicks: 0,
    sources: new Map(),
    paths: new Map(),
    devices: { mobile: 0, desktop: 0, unknown: 0 },
    surfaces: new Map(),
  };
}

function bump(map: Map<string, number>, key: string) {
  map.set(key, (map.get(key) ?? 0) + 1);
}

function rankedCounts(
  map: Map<string, number>,
  limit: number
): Array<{ label: string; count: number }> {
  return [...map.entries()]
    .map(([label, count]) => ({ label, count }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))
    .slice(0, limit);
}

function sourcesFrom(bucket: DayBucket): AdminTrafficSource[] {
  const total = Math.max(bucket.views, 1);
  return rankedCounts(bucket.sources, 8).map((row) => ({
    source: row.label,
    views: row.count,
    sharePercent: Math.round((row.count / total) * 1000) / 10,
  }));
}

function pathsFrom(bucket: DayBucket): AdminTrafficPath[] {
  return rankedCounts(bucket.paths, 8).map((row) => ({
    path: row.label,
    views: row.count,
  }));
}

function dayFromBucket(
  date: string,
  bucket: DayBucket,
  previous: DayBucket | undefined
): AdminDailyActivity {
  const clicks = bucket.contactClicks + bucket.bookingClicks;
  return {
    date,
    views: bucket.views,
    clicks,
    uniqueVisitors: bucket.visitors.size,
    newVisitors: bucket.newVisitors,
    contactClicks: bucket.contactClicks,
    bookingClicks: bucket.bookingClicks,
    viewsPercentChange: percentChange(bucket.views, previous?.views ?? 0),
    uniqueVisitorsPercentChange: percentChange(
      bucket.visitors.size,
      previous?.visitors.size ?? 0
    ),
    topSources: sourcesFrom(bucket),
    topPaths: pathsFrom(bucket),
    devices: bucket.devices,
    topSurfaces: rankedCounts(bucket.surfaces, 5)
      .filter((row) => row.label !== "Unknown")
      .map((row) => ({ surface: row.label, count: row.count })),
  };
}

export function buildAdminActivityCalendar(input: {
  now: Date;
  visits: readonly AdminActivityVisit[];
  clicks: readonly AdminActivityClick[];
  /** Pacific days ending today. Defaults to the ten-day overview. */
  days?: number;
}): AdminActivityCalendar {
  const span =
    input.days != null && input.days > 0
      ? Math.floor(input.days)
      : ADMIN_CALENDAR_DAYS;
  const currentKeys = listDayKeys(input.now, span);
  const previousEnd = zonedDayStart(
    shiftDayKey(currentKeys[0] ?? calendarDayKey(input.now), -1)
  );
  const previousKeys = listDayKeys(previousEnd, span);
  const currentKeySet = new Set(currentKeys);
  const dayBefore = shiftDayKey(currentKeys[0] ?? calendarDayKey(input.now), -1);

  const buckets = new Map<string, DayBucket>();
  for (const key of currentKeys) buckets.set(key, emptyBucket());
  if (!buckets.has(dayBefore)) buckets.set(dayBefore, emptyBucket());

  const windowVisitors = new Set<string>();
  for (const visit of input.visits) {
    const key = calendarDayKey(new Date(visit.occurredAt));
    if (currentKeySet.has(key) && visit.visitorKey) {
      windowVisitors.add(visit.visitorKey);
    }
    const bucket = buckets.get(key);
    if (!bucket) continue;
    bucket.views += 1;
    if (visit.visitorKey) bucket.visitors.add(visit.visitorKey);
    if (!currentKeySet.has(key)) continue;
    if (visit.isNewVisitor) bucket.newVisitors += 1;
    bump(bucket.sources, visit.source?.trim() || "Direct");
    const path = (visit.path ?? "/").slice(0, 80) || "/";
    bump(bucket.paths, path);
    const device = visit.device ?? "";
    if (device === "mobile") bucket.devices.mobile += 1;
    else if (device === "desktop") bucket.devices.desktop += 1;
    else bucket.devices.unknown += 1;
  }

  for (const click of input.clicks) {
    const key = calendarDayKey(new Date(click.occurredAt));
    const bucket = buckets.get(key);
    if (!bucket || !currentKeySet.has(key)) continue;
    if (click.kind === "booking") bucket.bookingClicks += 1;
    else bucket.contactClicks += 1;
    const surface = click.surface?.trim() || "Unknown";
    bump(bucket.surfaces, surface);
  }

  const days = currentKeys.map((date, index) => {
    const previousDate = index === 0 ? dayBefore : currentKeys[index - 1];
    return dayFromBucket(
      date,
      buckets.get(date) ?? emptyBucket(),
      buckets.get(previousDate ?? "")
    );
  });

  const viewStamps = input.visits.map((visit) => visit.occurredAt);
  const previousViews = sumValues(countByDay(viewStamps, previousKeys));
  const views = days.reduce((total, day) => total + day.views, 0);

  return {
    days,
    views,
    clicks: days.reduce((total, day) => total + day.clicks, 0),
    uniqueVisitors: windowVisitors.size,
    previousViews,
    viewsPercentChange: percentChange(views, previousViews),
  };
}
