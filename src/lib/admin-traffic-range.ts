/**
 * Full-analytics windows: 7, 30, or 90 Pacific calendar days, including today,
 * compared with the previous window of the same length.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import {
  activityRangeStartIso,
  buildAdminActivityCalendar,
  type AdminActivityClick,
  type AdminActivityVisit,
} from "@/lib/admin-activity-calendar";
import {
  friendlyTrafficSource,
  surfaceLabel,
} from "@/lib/admin-platform-pulse-service";
import {
  calendarDayKey,
  listDayKeys,
  shiftDayKey,
  zonedDayStart,
} from "@/lib/specialist-analytics-series";
import type {
  AdminActivityCalendar,
  AdminTrafficDeviceSplit,
  AdminTrafficPath,
  AdminTrafficRange,
  AdminTrafficRangeDays,
  AdminTrafficSource,
} from "@/types/admin-platform-pulse";

export const ADMIN_TRAFFIC_RANGES = [7, 30, 90] as const;

const PAGE_SIZE = 1000;
const MAX_ROWS = 200_000;

export function parseAdminTrafficRangeDays(
  raw: string | null
): AdminTrafficRangeDays {
  if (raw === "30" || raw === "90") return Number(raw) as AdminTrafficRangeDays;
  return 7;
}

function percentChange(current: number, baseline: number): number | null {
  if (baseline <= 0) return null;
  return ((current - baseline) / baseline) * 100;
}

function bump(map: Map<string, number>, key: string) {
  map.set(key, (map.get(key) ?? 0) + 1);
}

function ranked(
  map: Map<string, number>,
  limit: number
): Array<{ label: string; count: number }> {
  return [...map.entries()]
    .map(([label, count]) => ({ label, count }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))
    .slice(0, limit);
}

/** Start of the oldest day needed to compare this window with the one before it. */
export function trafficRangeStartIso(now: Date, days: AdminTrafficRangeDays): string {
  const current = listDayKeys(now, days);
  const previousEnd = zonedDayStart(shiftDayKey(current[0] ?? calendarDayKey(now), -1));
  const previous = listDayKeys(previousEnd, days);
  return zonedDayStart(previous[0] ?? calendarDayKey(now)).toISOString();
}

export function buildAdminTrafficRange(input: {
  now: Date;
  days: AdminTrafficRangeDays;
  visits: readonly AdminActivityVisit[];
  clicks: readonly AdminActivityClick[];
}): AdminTrafficRange {
  const currentKeys = listDayKeys(input.now, input.days);
  const previousEnd = zonedDayStart(
    shiftDayKey(currentKeys[0] ?? calendarDayKey(input.now), -1)
  );
  const previousKeys = new Set(listDayKeys(previousEnd, input.days));
  const currentKeySet = new Set(currentKeys);

  let views = 0;
  let prevViews = 0;
  let newVisitors = 0;
  let contactClicks = 0;
  let bookingClicks = 0;
  const visitors = new Set<string>();
  const prevVisitors = new Set<string>();
  const sources = new Map<string, number>();
  const paths = new Map<string, number>();
  const surfaces = new Map<string, number>();
  const devices: AdminTrafficDeviceSplit = {
    mobile: 0,
    desktop: 0,
    unknown: 0,
  };

  for (const visit of input.visits) {
    const key = calendarDayKey(new Date(visit.occurredAt));
    if (currentKeySet.has(key)) {
      views += 1;
      if (visit.visitorKey) visitors.add(visit.visitorKey);
      if (visit.isNewVisitor) newVisitors += 1;
      bump(sources, visit.source?.trim() || "Direct");
      bump(paths, (visit.path ?? "/").slice(0, 80) || "/");
      if (visit.device === "mobile") devices.mobile += 1;
      else if (visit.device === "desktop") devices.desktop += 1;
      else devices.unknown += 1;
    } else if (previousKeys.has(key)) {
      prevViews += 1;
      if (visit.visitorKey) prevVisitors.add(visit.visitorKey);
    }
  }

  for (const click of input.clicks) {
    const key = calendarDayKey(new Date(click.occurredAt));
    if (!currentKeySet.has(key)) continue;
    if (click.kind === "booking") bookingClicks += 1;
    else contactClicks += 1;
    const surface = click.surface?.trim() || "Unknown";
    if (surface !== "Unknown") bump(surfaces, surface);
  }

  const viewTotal = Math.max(views, 1);
  const topSources: AdminTrafficSource[] = ranked(sources, 10).map((row) => ({
    source: row.label,
    views: row.count,
    sharePercent: Math.round((row.count / viewTotal) * 1000) / 10,
  }));
  const topPaths: AdminTrafficPath[] = ranked(paths, 8).map((row) => ({
    path: row.label,
    views: row.count,
  }));

  return {
    days: input.days,
    views,
    uniqueVisitors: visitors.size,
    prevViews,
    prevUniqueVisitors: prevVisitors.size,
    viewsPercentChange: percentChange(views, prevViews),
    uniqueVisitorsPercentChange: percentChange(visitors.size, prevVisitors.size),
    newVisitors,
    topSources,
    topPaths,
    devices,
    contactClicks,
    bookingClicks,
    topSurfaces: ranked(surfaces, 8).map((row) => ({
      surface: row.label,
      count: row.count,
    })),
  };
}

async function readSince(
  supabase: SupabaseClient,
  table: "site_visits" | "specialist_engagement_events",
  columns: string,
  sinceIso: string,
  eventTypes?: readonly string[]
): Promise<{ rows: Record<string, unknown>[]; error: string | null }> {
  const rows: Record<string, unknown>[] = [];
  for (let from = 0; from < MAX_ROWS; from += PAGE_SIZE) {
    let query = supabase
      .from(table)
      .select(columns)
      .gte("occurred_at", sinceIso)
      .order("occurred_at", { ascending: true })
      .range(from, from + PAGE_SIZE - 1);
    if (eventTypes) query = query.in("event_type", [...eventTypes]);
    const { data, error } = await query;
    if (error) return { rows, error: error.message };
    const page = (data ?? []) as unknown as Record<string, unknown>[];
    rows.push(...page);
    if (page.length < PAGE_SIZE) return { rows, error: null };
  }
  console.warn(`[SMOAC admin] ${table} range read hit ${MAX_ROWS} rows`);
  return { rows, error: null };
}

function sourceLabel(row: Record<string, unknown>): string {
  const utm = row.utm_source == null ? null : String(row.utm_source);
  const host = row.referrer_host == null ? null : String(row.referrer_host);
  if (utm) return friendlyTrafficSource(utm);
  if (host) return friendlyTrafficSource(host);
  return "Direct";
}

/** Live counts for the full-analytics range switch. */
export async function loadAdminTrafficRange(
  supabase: SupabaseClient,
  days: AdminTrafficRangeDays,
  now = new Date()
): Promise<AdminTrafficRange | null> {
  const sinceIso = trafficRangeStartIso(now, days);
  const [visitsResult, clicksResult] = await Promise.all([
    readSince(
      supabase,
      "site_visits",
      "occurred_at, visitor_key, utm_source, referrer_host, path, device, is_new_visitor",
      sinceIso
    ),
    readSince(
      supabase,
      "specialist_engagement_events",
      "occurred_at, event_type, surface",
      sinceIso,
      ["contact_click", "booking_click"]
    ),
  ]);

  if (visitsResult.error) {
    console.warn("[SMOAC admin] traffic range visits failed:", visitsResult.error);
    return null;
  }
  if (clicksResult.error) {
    console.warn("[SMOAC admin] traffic range clicks failed:", clicksResult.error);
  }

  const visits: AdminActivityVisit[] = visitsResult.rows.map((row) => ({
    occurredAt: String(row.occurred_at ?? ""),
    visitorKey: String(row.visitor_key ?? ""),
    source: sourceLabel(row),
    path: String(row.path ?? "/").slice(0, 80) || "/",
    device: row.device == null ? null : String(row.device),
    isNewVisitor: Boolean(row.is_new_visitor),
  }));

  const clicks: AdminActivityClick[] = clicksResult.error
    ? []
    : clicksResult.rows.map((row) => ({
        occurredAt: String(row.occurred_at ?? ""),
        kind: row.event_type === "booking_click" ? "booking" : "contact",
        surface: surfaceLabel(
          row.surface == null ? null : String(row.surface)
        ),
      }));

  return buildAdminTrafficRange({ now, days, visits, clicks });
}

/** Per-day views and clicks for the overview calendar, including the prior window. */
export async function loadAdminActivityCalendar(
  supabase: SupabaseClient,
  days: number,
  now = new Date()
): Promise<AdminActivityCalendar | null> {
  const sinceIso = activityRangeStartIso(now, days);
  const [visitsResult, clicksResult] = await Promise.all([
    readSince(
      supabase,
      "site_visits",
      "occurred_at, visitor_key, utm_source, referrer_host, path, device, is_new_visitor",
      sinceIso
    ),
    readSince(
      supabase,
      "specialist_engagement_events",
      "occurred_at, event_type, surface",
      sinceIso,
      ["contact_click", "booking_click"]
    ),
  ]);

  if (visitsResult.error) {
    console.warn("[SMOAC admin] activity calendar visits failed:", visitsResult.error);
    return null;
  }
  if (clicksResult.error) {
    console.warn("[SMOAC admin] activity calendar clicks failed:", clicksResult.error);
  }

  const visits: AdminActivityVisit[] = visitsResult.rows.map((row) => ({
    occurredAt: String(row.occurred_at ?? ""),
    visitorKey: String(row.visitor_key ?? ""),
    source: sourceLabel(row),
    path: String(row.path ?? "/").slice(0, 80) || "/",
    device: row.device == null ? null : String(row.device),
    isNewVisitor: Boolean(row.is_new_visitor),
  }));

  const clicks: AdminActivityClick[] = clicksResult.error
    ? []
    : clicksResult.rows.map((row) => ({
        occurredAt: String(row.occurred_at ?? ""),
        kind: row.event_type === "booking_click" ? "booking" : "contact",
        surface: surfaceLabel(row.surface == null ? null : String(row.surface)),
      }));

  return buildAdminActivityCalendar({ now, days, visits, clicks });
}
