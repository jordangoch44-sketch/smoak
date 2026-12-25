/**
 * Product analytics aggregation over the `product_events` table:
 * onboarding funnels per user type, top pages, top exit pages, and
 * onboarding completion times. Aggregate only — no per-user rows leave
 * this module. Shared by the token-gated /api/admin/analytics endpoint
 * and the admin console's product-analytics route.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import { readAdminAnalyticsSince } from "@/lib/admin-analytics-rows";
import {
  calendarDayKey,
  listDayKeys,
  zonedDayStart,
} from "@/lib/specialist-analytics-series";
import {
  CONSUMER_ONBOARDING_STEPS,
  SPECIALIST_ONBOARDING_STEPS,
  type ProductUserType,
} from "@/lib/product-events";

export interface ProductEventRow {
  occurred_at: string;
  event_type: string;
  user_type: string | null;
  session_id: string;
  path: string | null;
  step_id: string | null;
  step_index: number | null;
  duration_seconds: number | null;
}

export interface OnboardingFunnelStep {
  step_id: string;
  step_index: number;
  /** Distinct sessions that viewed the step. */
  viewed: number;
  /** Distinct sessions that completed the step. */
  completed: number;
  /** Average seconds on the step, from completion events. */
  avg_time_seconds: number | null;
}

export interface OnboardingFunnelStage {
  /** "started", a step_id, "completed", or "profile_published". */
  stage: string;
  count: number;
  drop_from_previous: number | null;
  drop_percent: number | null;
}

export interface OnboardingFunnel {
  user_type: ProductUserType;
  started: number;
  steps: OnboardingFunnelStep[];
  completed: number;
  /** Specialist only: profiles published (admin approval) in the window. */
  profile_published: number | null;
  /** Completed registrations in the window (funnel report only). */
  signup_completed: number;
  stages: OnboardingFunnelStage[];
  /** Stage key with the worst drop-off, excluding the publish transition. */
  worst_drop_stage: string | null;
  worst_drop_percent: number | null;
}

export interface TopPageRow {
  path: string;
  views: number;
  unique_sessions: number;
  avg_time_on_page_seconds: number | null;
}

export interface TopExitPageRow {
  path: string;
  exits: number;
  exit_rate: number | null;
}

export interface OnboardingTimeReport {
  completions: number;
  avg_seconds: number | null;
  median_seconds: number | null;
  avg_per_step: Array<{ step_id: string; avg_seconds: number }>;
}

export interface ProductAnalyticsReport {
  onboarding_funnel: OnboardingFunnel[];
  top_pages: TopPageRow[];
  top_exit_pages: TopExitPageRow[];
  onboarding_time: OnboardingTimeReport;
}

const PRODUCT_EVENT_COLUMNS =
  "occurred_at, event_type, user_type, session_id, path, step_id, step_index, duration_seconds";

const STEP_LISTS: Record<ProductUserType, readonly string[]> = {
  specialist: SPECIALIST_ONBOARDING_STEPS,
  consumer: CONSUMER_ONBOARDING_STEPS,
};

function round1(value: number): number {
  return Number(value.toFixed(1));
}

function average(values: number[]): number | null {
  if (values.length === 0) return null;
  return round1(values.reduce((sum, v) => sum + v, 0) / values.length);
}

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return round1(
    sorted.length % 2 === 1
      ? sorted[mid]
      : (sorted[mid - 1] + sorted[mid]) / 2
  );
}

function buildFunnel(
  userType: ProductUserType,
  rows: ProductEventRow[]
): OnboardingFunnel {
  const mine = rows.filter((row) => row.user_type === userType);

  const startedSessions = new Set<string>();
  const completedSessions = new Set<string>();
  let signupCompleted = 0;
  let profilePublished = 0;

  const viewedByStep = new Map<string, Set<string>>();
  const completedByStep = new Map<string, Set<string>>();
  const stepDurations = new Map<string, number[]>();

  for (const row of mine) {
    switch (row.event_type) {
      case "onboarding_started":
        startedSessions.add(row.session_id);
        break;
      case "onboarding_completed":
        completedSessions.add(row.session_id);
        break;
      case "signup_completed":
        signupCompleted += 1;
        break;
      case "profile_published":
        profilePublished += 1;
        break;
      case "onboarding_step_viewed":
        if (row.step_id) {
          if (!viewedByStep.has(row.step_id))
            viewedByStep.set(row.step_id, new Set());
          viewedByStep.get(row.step_id)!.add(row.session_id);
        }
        break;
      case "onboarding_step_completed":
        if (row.step_id) {
          if (!completedByStep.has(row.step_id))
            completedByStep.set(row.step_id, new Set());
          completedByStep.get(row.step_id)!.add(row.session_id);
          if (row.duration_seconds != null) {
            if (!stepDurations.has(row.step_id))
              stepDurations.set(row.step_id, []);
            stepDurations.get(row.step_id)!.push(row.duration_seconds);
          }
        }
        break;
      default:
        break;
    }
  }

  const steps: OnboardingFunnelStep[] = STEP_LISTS[userType].map(
    (stepId, index) => ({
      step_id: stepId,
      step_index: index,
      viewed: viewedByStep.get(stepId)?.size ?? 0,
      completed: completedByStep.get(stepId)?.size ?? 0,
      avg_time_seconds: average(stepDurations.get(stepId) ?? []),
    })
  );

  const stageCounts: Array<{ stage: string; count: number }> = [
    { stage: "started", count: startedSessions.size },
    ...steps.map((step) => ({ stage: step.step_id, count: step.viewed })),
    { stage: "completed", count: completedSessions.size },
  ];
  if (userType === "specialist") {
    /* Publish happens on admin approval, in the admin's session — the
     * count is real but its drop-off is not session-true, so it is kept
     * out of the worst-drop computation below. */
    stageCounts.push({ stage: "profile_published", count: profilePublished });
  }

  let worstDropStage: string | null = null;
  let worstDropPercent: number | null = null;
  const stages: OnboardingFunnelStage[] = stageCounts.map((entry, index) => {
    const previous = index > 0 ? stageCounts[index - 1] : null;
    const drop =
      previous && previous.count > 0
        ? Math.max(0, previous.count - entry.count)
        : null;
    const dropPercent =
      drop != null && previous && previous.count > 0
        ? round1((drop / previous.count) * 100)
        : null;
    if (
      entry.stage !== "profile_published" &&
      dropPercent != null &&
      (worstDropPercent == null || dropPercent > worstDropPercent)
    ) {
      worstDropPercent = dropPercent;
      worstDropStage = entry.stage;
    }
    return {
      stage: entry.stage,
      count: entry.count,
      drop_from_previous: drop,
      drop_percent: dropPercent,
    };
  });

  return {
    user_type: userType,
    started: startedSessions.size,
    steps,
    completed: completedSessions.size,
    profile_published: userType === "specialist" ? profilePublished : null,
    signup_completed: signupCompleted,
    stages,
    worst_drop_stage: worstDropStage,
    worst_drop_percent: worstDropPercent,
  };
}

function buildOnboardingTime(rows: ProductEventRow[]): OnboardingTimeReport {
  const startedAt = new Map<string, number>();
  const completedAt = new Map<string, number>();
  const stepDurations = new Map<string, number[]>();

  for (const row of rows) {
    if (row.event_type !== "onboarding_started" &&
        row.event_type !== "onboarding_completed" &&
        row.event_type !== "onboarding_step_completed") {
      continue;
    }
    const at = new Date(row.occurred_at).getTime();
    if (Number.isNaN(at)) continue;
    const key = `${row.user_type ?? ""}\t${row.session_id}`;
    if (row.event_type === "onboarding_started") {
      if (!startedAt.has(key) || at < startedAt.get(key)!) startedAt.set(key, at);
    } else if (row.event_type === "onboarding_completed") {
      if (!completedAt.has(key) || at < completedAt.get(key)!)
        completedAt.set(key, at);
    } else if (row.step_id && row.duration_seconds != null) {
      if (!stepDurations.has(row.step_id)) stepDurations.set(row.step_id, []);
      stepDurations.get(row.step_id)!.push(row.duration_seconds);
    }
  }

  const totals: number[] = [];
  for (const [key, start] of startedAt) {
    const end = completedAt.get(key);
    if (end != null && end >= start) totals.push((end - start) / 1000);
  }

  return {
    completions: totals.length,
    avg_seconds: average(totals),
    median_seconds: median(totals),
    avg_per_step: [...stepDurations.entries()]
      .map(([step_id, values]) => ({
        step_id,
        avg_seconds: average(values) ?? 0,
      }))
      .sort((a, b) => b.avg_seconds - a.avg_seconds),
  };
}

/** Pure aggregation — exported for reuse and testing. */
export function buildProductAnalyticsReport(
  rows: ProductEventRow[]
): ProductAnalyticsReport {
  const viewsByPath = new Map<string, { views: number; sessions: Set<string> }>();
  const exitDurations = new Map<string, number[]>();
  const exitsByPath = new Map<string, number>();

  for (const row of rows) {
    if (!row.path) continue;
    if (row.event_type === "page_view") {
      if (!viewsByPath.has(row.path))
        viewsByPath.set(row.path, { views: 0, sessions: new Set() });
      const entry = viewsByPath.get(row.path)!;
      entry.views += 1;
      entry.sessions.add(row.session_id);
    } else if (row.event_type === "page_exit") {
      exitsByPath.set(row.path, (exitsByPath.get(row.path) ?? 0) + 1);
      if (row.duration_seconds != null) {
        if (!exitDurations.has(row.path)) exitDurations.set(row.path, []);
        exitDurations.get(row.path)!.push(row.duration_seconds);
      }
    }
  }

  const topPages: TopPageRow[] = [...viewsByPath.entries()]
    .map(([path, entry]) => ({
      path,
      views: entry.views,
      unique_sessions: entry.sessions.size,
      avg_time_on_page_seconds: average(exitDurations.get(path) ?? []),
    }))
    .sort((a, b) => b.views - a.views || a.path.localeCompare(b.path))
    .slice(0, 10);

  const topExitPages: TopExitPageRow[] = [...exitsByPath.entries()]
    .map(([path, exits]) => {
      const views = viewsByPath.get(path)?.views ?? 0;
      return {
        path,
        exits,
        exit_rate: views > 0 ? round1((exits / views) * 100) : null,
      };
    })
    .sort((a, b) => b.exits - a.exits || a.path.localeCompare(b.path))
    .slice(0, 10);

  return {
    onboarding_funnel: [
      buildFunnel("specialist", rows),
      buildFunnel("consumer", rows),
    ],
    top_pages: topPages,
    top_exit_pages: topExitPages,
    onboarding_time: buildOnboardingTime(rows),
  };
}

/**
 * Load and aggregate product events for the last `days` Pacific calendar
 * days (including today). Returns null when the table cannot be read
 * (e.g. migration not applied yet) so callers can degrade gracefully.
 */
export async function loadProductAnalytics(
  supabase: SupabaseClient,
  days: number,
  now = new Date()
): Promise<ProductAnalyticsReport | null> {
  const dayKeys = listDayKeys(now, days);
  const sinceIso = zonedDayStart(
    dayKeys[0] ?? calendarDayKey(now)
  ).toISOString();

  const { rows, error } = await readAdminAnalyticsSince(
    supabase,
    "product_events",
    PRODUCT_EVENT_COLUMNS,
    sinceIso
  );
  if (error) {
    console.warn("[SMOAC admin] product_events read failed:", error);
    return null;
  }

  return buildProductAnalyticsReport(
    rows.map((row) => ({
      occurred_at: String(row.occurred_at ?? ""),
      event_type: String(row.event_type ?? ""),
      user_type: row.user_type == null ? null : String(row.user_type),
      session_id: String(row.session_id ?? ""),
      path: row.path == null ? null : String(row.path),
      step_id: row.step_id == null ? null : String(row.step_id),
      step_index:
        typeof row.step_index === "number" ? row.step_index : null,
      duration_seconds:
        typeof row.duration_seconds === "number"
          ? row.duration_seconds
          : null,
    }))
  );
}
