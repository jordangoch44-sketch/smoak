/**
 * Read-only aggregate analytics for the token-gated Jarvis endpoint.
 * SELECT/count only. Never returns names, emails, phones, user IDs,
 * message bodies, street addresses, or coordinates.
 */

import { timingSafeEqual } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  ANALYTICS_TIME_ZONE,
  calendarDayKey,
  listDayKeys,
  zonedDayStart,
} from "@/lib/specialist-analytics-series";
import {
  buildProductAnalyticsReport,
  type OnboardingFunnel,
  type OnboardingTimeReport,
  type ProductEventRow,
  type TopExitPageRow,
  type TopPageRow,
} from "@/lib/admin-product-analytics";

export const ANALYTICS_DEFAULT_DAYS = 30;
export const ANALYTICS_MIN_DAYS = 1;
export const ANALYTICS_MAX_DAYS = 365;
export const ANALYTICS_RECENT_SIGNUP_CAP = 20;
/** JS grouping fallback: fetch at most this many rows per table. */
export const ANALYTICS_ROW_CAP = 5_000;
const PAGE_SIZE = 1_000;

const NO_STORE_HEADERS = {
  "Cache-Control": "no-store",
} as const;

export type AnalyticsUserType = "specialist" | "consumer";

export interface AdminReadonlyAnalytics {
  generated_at: string;
  window_days: number;
  totals: {
    users: number | null;
    specialists: number | null;
    consumers: number | null;
    specialist_profiles_completed: number | null;
    specialist_profiles_live: number | null;
    inquiries_total: number | null;
    messages_total: number | null;
    reviews_total: number | null;
  };
  new_in_window: {
    users: number | null;
    specialists: number | null;
    consumers: number | null;
    inquiries: number | null;
    messages: number | null;
  };
  signups_by_day: Array<{
    date: string;
    specialists: number;
    consumers: number;
  }>;
  specialists_by_area: Array<{ area: string; count: number }>;
  specialists_by_category: Array<{ category: string; count: number }>;
  signups_by_source: Array<{
    utm_source: string;
    utm_medium: string;
    utm_campaign: string;
    user_type: string;
    count: number;
  }>;
  funnel: {
    registered: number | null;
    profile_completed: number | null;
    profile_completion_rate: number | null;
  };
  recent_signups: Array<{
    created_at: string;
    user_type: string;
    area: string | null;
    utm_source: string | null;
    utm_campaign: string | null;
  }>;
  /** null until the product_events table exists / has data access. */
  onboarding_funnel: OnboardingFunnel[] | null;
  top_pages: TopPageRow[];
  top_exit_pages: TopExitPageRow[];
  /** null until the product_events table exists / has data access. */
  onboarding_time: OnboardingTimeReport | null;
}

export interface RoleSignupRow {
  user_id: string;
  role: string;
  created_at: string;
}

export interface ProfileSignupRow {
  user_id: string;
  created_at: string;
  specialist_neighborhood: string | null;
  client_neighborhood: string | null;
  client_zip_code: string | null;
  specialist_city: string | null;
  client_city: string | null;
  first_utm_source?: string | null;
  first_utm_medium?: string | null;
  first_utm_campaign?: string | null;
}

export interface LiveSpecialistRow {
  user_id: string | null;
  neighborhood: string | null;
  zip_code: string | null;
  city: string | null;
  profession: string | null;
}

export function analyticsNoStoreHeaders(): Record<string, string> {
  return { ...NO_STORE_HEADERS };
}

export function parseAnalyticsDays(raw: string | null): number {
  if (raw == null || raw.trim() === "") return ANALYTICS_DEFAULT_DAYS;
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed)) return ANALYTICS_DEFAULT_DAYS;
  return Math.min(ANALYTICS_MAX_DAYS, Math.max(ANALYTICS_MIN_DAYS, parsed));
}

export function readAnalyticsApiToken(): string | null {
  const token = process.env.ANALYTICS_API_TOKEN?.trim() ?? "";
  return token.length > 0 ? token : null;
}

export function bearerTokenFromHeader(header: string | null): string | null {
  if (!header) return null;
  const match = header.match(/^Bearer\s+(\S+)\s*$/i);
  return match?.[1] ?? null;
}

/** Constant-time compare. Unequal lengths never call timingSafeEqual. */
export function analyticsTokensMatch(
  provided: string,
  expected: string
): boolean {
  const left = Buffer.from(provided);
  const right = Buffer.from(expected);
  if (left.length === 0 || left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}

export function marketplaceUserType(role: string): AnalyticsUserType | null {
  if (role === "specialist") return "specialist";
  if (role === "client") return "consumer";
  return null;
}

export function publicAreaLabel(input: {
  neighborhood?: string | null;
  zip?: string | null;
  city?: string | null;
}): string | null {
  const neighborhood = trimToNull(input.neighborhood);
  if (neighborhood) return neighborhood;
  const zip = trimToNull(input.zip);
  if (zip) return zip;
  return trimToNull(input.city);
}

function trimToNull(value: string | null | undefined): string | null {
  const trimmed = String(value ?? "").trim();
  return trimmed.length > 0 ? trimmed : null;
}

function isMissingColumnError(message: string): boolean {
  return /42703|column.*does not exist|PGRST204|schema cache/i.test(message);
}

type FilterableQuery = {
  eq: (column: string, value: string) => FilterableQuery;
  gte: (column: string, value: string) => FilterableQuery;
  in: (column: string, values: string[]) => FilterableQuery;
  range: (from: number, to: number) => FilterableQuery;
} & PromiseLike<{
  data: unknown;
  count: number | null;
  error: { message: string } | null;
}>;

function tableQuery(supabase: SupabaseClient, table: string): {
  select: (
    columns: string,
    options?: { count?: "exact"; head?: boolean }
  ) => FilterableQuery;
} {
  return supabase.from(table) as unknown as {
    select: (
      columns: string,
      options?: { count?: "exact"; head?: boolean }
    ) => FilterableQuery;
  };
}

async function countExact(
  supabase: SupabaseClient,
  table: string,
  apply?: (query: FilterableQuery) => FilterableQuery
): Promise<number | null> {
  const base = tableQuery(supabase, table).select("*", {
    count: "exact",
    head: true,
  });
  const query = apply ? apply(base) : base;
  const { count, error } = await query;
  if (error) {
    console.warn(`[analytics] count ${table} failed:`, error.message);
    return null;
  }
  return count ?? 0;
}

async function fetchCappedRows<T>(
  supabase: SupabaseClient,
  table: string,
  columns: string,
  apply?: (query: FilterableQuery) => FilterableQuery
): Promise<T[] | null> {
  const rows: T[] = [];
  for (let from = 0; from < ANALYTICS_ROW_CAP; from += PAGE_SIZE) {
    const to = Math.min(from + PAGE_SIZE, ANALYTICS_ROW_CAP) - 1;
    const base = tableQuery(supabase, table).select(columns);
    const filtered = apply ? apply(base) : base;
    const { data, error } = await filtered.range(from, to);
    if (error) {
      console.warn(`[analytics] select ${table} failed:`, error.message);
      return null;
    }
    const page = (Array.isArray(data) ? data : []) as T[];
    rows.push(...page);
    if (page.length < PAGE_SIZE) break;
  }
  return rows;
}

function increment(map: Map<string, number>, key: string): void {
  map.set(key, (map.get(key) ?? 0) + 1);
}

function sortedCounts(
  map: Map<string, number>
): Array<{ key: string; count: number }> {
  return [...map.entries()]
    .map(([key, count]) => ({ key, count }))
    .sort((a, b) => b.count - a.count || a.key.localeCompare(b.key));
}

function completionRate(
  completed: number | null,
  registered: number | null
): number | null {
  if (completed == null || registered == null) return null;
  if (registered <= 0) return 0;
  return Number(((completed / registered) * 100).toFixed(1));
}

export function buildReadonlyAnalyticsPayload(input: {
  now: Date;
  windowDays: number;
  totals: AdminReadonlyAnalytics["totals"];
  newInWindow: AdminReadonlyAnalytics["new_in_window"];
  roles: RoleSignupRow[];
  profiles: ProfileSignupRow[];
  liveSpecialists: LiveSpecialistRow[];
  utmAvailable: boolean;
  /** Pre-aggregated product_events report; null when unavailable. */
  productAnalytics?: {
    onboarding_funnel: OnboardingFunnel[];
    top_pages: TopPageRow[];
    top_exit_pages: TopExitPageRow[];
    onboarding_time: OnboardingTimeReport;
  } | null;
}): AdminReadonlyAnalytics {
  const windowStart = zonedDayStart(
    listDayKeys(input.now, input.windowDays)[0] ??
      calendarDayKey(input.now, ANALYTICS_TIME_ZONE)
  );
  const dayKeys = listDayKeys(input.now, input.windowDays);
  const specialistsByDay = new Map(dayKeys.map((key) => [key, 0]));
  const consumersByDay = new Map(dayKeys.map((key) => [key, 0]));

  const profileByUser = new Map(
    input.profiles.map((row) => [row.user_id, row] as const)
  );
  const listingByUser = new Map<string, LiveSpecialistRow>();
  for (const listing of input.liveSpecialists) {
    if (listing.user_id) listingByUser.set(listing.user_id, listing);
  }

  const marketplaceRoles = input.roles.filter((row) =>
    Boolean(marketplaceUserType(row.role))
  );

  for (const row of marketplaceRoles) {
    const created = new Date(row.created_at);
    if (Number.isNaN(created.getTime()) || created < windowStart) continue;
    const day = calendarDayKey(created);
    const type = marketplaceUserType(row.role);
    if (type === "specialist" && specialistsByDay.has(day)) {
      specialistsByDay.set(day, (specialistsByDay.get(day) ?? 0) + 1);
    }
    if (type === "consumer" && consumersByDay.has(day)) {
      consumersByDay.set(day, (consumersByDay.get(day) ?? 0) + 1);
    }
  }

  const areaCounts = new Map<string, number>();
  const categoryCounts = new Map<string, number>();
  for (const listing of input.liveSpecialists) {
    const area =
      publicAreaLabel({
        neighborhood: listing.neighborhood,
        zip: listing.zip_code,
        city: listing.city,
      }) ?? "Unknown";
    increment(areaCounts, area);
    increment(categoryCounts, trimToNull(listing.profession) ?? "Unknown");
  }

  const sourceCounts = new Map<string, number>();
  if (input.utmAvailable) {
    for (const row of marketplaceRoles) {
      const created = new Date(row.created_at);
      if (Number.isNaN(created.getTime()) || created < windowStart) continue;
      const type = marketplaceUserType(row.role);
      if (!type) continue;
      const profile = profileByUser.get(row.user_id);
      const source = trimToNull(profile?.first_utm_source) ?? "(none)";
      const medium = trimToNull(profile?.first_utm_medium) ?? "(none)";
      const campaign = trimToNull(profile?.first_utm_campaign) ?? "(none)";
      increment(sourceCounts, `${source}\t${medium}\t${campaign}\t${type}`);
    }
  }

  const recent = [...marketplaceRoles]
    .sort(
      (a, b) =>
        new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    )
    .slice(0, ANALYTICS_RECENT_SIGNUP_CAP)
    .map((row) => {
      const type = marketplaceUserType(row.role) ?? "consumer";
      const profile = profileByUser.get(row.user_id);
      const listing = listingByUser.get(row.user_id);
      const area =
        type === "specialist"
          ? publicAreaLabel({
              neighborhood:
                listing?.neighborhood ?? profile?.specialist_neighborhood,
              zip: listing?.zip_code,
              city: listing?.city ?? profile?.specialist_city,
            })
          : publicAreaLabel({
              neighborhood: profile?.client_neighborhood,
              zip: profile?.client_zip_code,
              city: profile?.client_city,
            });
      return {
        created_at: new Date(row.created_at).toISOString(),
        user_type: type,
        area,
        utm_source: input.utmAvailable
          ? trimToNull(profile?.first_utm_source)
          : null,
        utm_campaign: input.utmAvailable
          ? trimToNull(profile?.first_utm_campaign)
          : null,
      };
    });

  return {
    generated_at: input.now.toISOString(),
    window_days: input.windowDays,
    totals: input.totals,
    new_in_window: input.newInWindow,
    signups_by_day: dayKeys.map((date) => ({
      date,
      specialists: specialistsByDay.get(date) ?? 0,
      consumers: consumersByDay.get(date) ?? 0,
    })),
    specialists_by_area: sortedCounts(areaCounts).map(({ key, count }) => ({
      area: key,
      count,
    })),
    specialists_by_category: sortedCounts(categoryCounts).map(
      ({ key, count }) => ({
        category: key,
        count,
      })
    ),
    signups_by_source: input.utmAvailable
      ? sortedCounts(sourceCounts).map(({ key, count }) => {
          const [utm_source, utm_medium, utm_campaign, user_type] =
            key.split("\t");
          return {
            utm_source: utm_source ?? "(none)",
            utm_medium: utm_medium ?? "(none)",
            utm_campaign: utm_campaign ?? "(none)",
            user_type: user_type ?? "consumer",
            count,
          };
        })
      : [],
    funnel: {
      registered: input.totals.specialists,
      profile_completed: input.totals.specialist_profiles_completed,
      profile_completion_rate: completionRate(
        input.totals.specialist_profiles_completed,
        input.totals.specialists
      ),
    },
    recent_signups: recent,
    onboarding_funnel: input.productAnalytics?.onboarding_funnel ?? null,
    top_pages: input.productAnalytics?.top_pages ?? [],
    top_exit_pages: input.productAnalytics?.top_exit_pages ?? [],
    onboarding_time: input.productAnalytics?.onboarding_time ?? null,
  };
}

async function loadProfilesForAnalytics(
  supabase: SupabaseClient
): Promise<{ rows: ProfileSignupRow[]; utmAvailable: boolean } | null> {
  const baseColumns =
    "user_id, created_at, specialist_neighborhood, client_neighborhood, client_zip_code, specialist_city, client_city";
  const utmColumns = `${baseColumns}, first_utm_source, first_utm_medium, first_utm_campaign`;

  const withUtm = await fetchCappedRows<ProfileSignupRow>(
    supabase,
    "profiles",
    utmColumns
  );
  if (withUtm) return { rows: withUtm, utmAvailable: true };

  const probe = await supabase.from("profiles").select(utmColumns).limit(1);
  if (probe.error && isMissingColumnError(probe.error.message)) {
    const withoutUtm = await fetchCappedRows<ProfileSignupRow>(
      supabase,
      "profiles",
      baseColumns
    );
    if (!withoutUtm) return null;
    return { rows: withoutUtm, utmAvailable: false };
  }

  return null;
}

export async function buildAdminReadonlyAnalytics(
  supabase: SupabaseClient,
  windowDays: number,
  now = new Date()
): Promise<AdminReadonlyAnalytics> {
  const dayKeys = listDayKeys(now, windowDays);
  const windowStartIso = zonedDayStart(
    dayKeys[0] ?? calendarDayKey(now)
  ).toISOString();

  const [
    users,
    specialists,
    consumers,
    completed,
    live,
    inquiries,
    messages,
    reviews,
    newUsers,
    newSpecialists,
    newConsumers,
    newInquiries,
    newMessages,
    roles,
    profilesResult,
    liveSpecialists,
    productEventRows,
  ] = await Promise.all([
    countExact(supabase, "profiles"),
    countExact(supabase, "user_roles", (q) => q.eq("role", "specialist")),
    countExact(supabase, "user_roles", (q) => q.eq("role", "client")),
    countExact(supabase, "specialist_applications", (q) =>
      q.in("profile_status", ["PENDING_APPROVAL", "APPROVED"])
    ),
    countExact(supabase, "specialist_profiles", (q) =>
      q.eq("status", "approved")
    ),
    countExact(supabase, "inquiry_conversations"),
    countExact(supabase, "inquiry_messages"),
    countExact(supabase, "specialist_reviews", (q) =>
      q.eq("status", "published")
    ),
    countExact(supabase, "profiles", (q) => q.gte("created_at", windowStartIso)),
    countExact(supabase, "user_roles", (q) =>
      q.eq("role", "specialist").gte("created_at", windowStartIso)
    ),
    countExact(supabase, "user_roles", (q) =>
      q.eq("role", "client").gte("created_at", windowStartIso)
    ),
    countExact(supabase, "inquiry_conversations", (q) =>
      q.gte("created_at", windowStartIso)
    ),
    countExact(supabase, "inquiry_messages", (q) =>
      q.gte("created_at", windowStartIso)
    ),
    fetchCappedRows<RoleSignupRow>(
      supabase,
      "user_roles",
      "user_id, role, created_at"
    ),
    loadProfilesForAnalytics(supabase),
    fetchCappedRows<LiveSpecialistRow>(
      supabase,
      "specialist_profiles",
      "user_id, neighborhood, zip_code, city, profession",
      (q) => q.eq("status", "approved")
    ),
    /* Null when the product_events migration has not landed yet. */
    fetchCappedRows<ProductEventRow>(
      supabase,
      "product_events",
      "occurred_at, event_type, user_type, session_id, path, step_id, step_index, duration_seconds",
      (q) => q.gte("occurred_at", windowStartIso)
    ),
  ]);

  return buildReadonlyAnalyticsPayload({
    now,
    windowDays,
    totals: {
      users,
      specialists,
      consumers,
      specialist_profiles_completed: completed,
      specialist_profiles_live: live,
      inquiries_total: inquiries,
      messages_total: messages,
      reviews_total: reviews,
    },
    newInWindow: {
      users: newUsers,
      specialists: newSpecialists,
      consumers: newConsumers,
      inquiries: newInquiries,
      messages: newMessages,
    },
    roles: roles ?? [],
    profiles: profilesResult?.rows ?? [],
    liveSpecialists: liveSpecialists ?? [],
    utmAvailable: profilesResult?.utmAvailable ?? false,
    productAnalytics: productEventRows
      ? buildProductAnalyticsReport(productEventRows)
      : null,
  });
}

