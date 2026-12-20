/**
 * Page through admin analytics tables. Supabase returns at most 1,000 rows
 * per request, so a single `.limit()` silently drops the rest of the window.
 */

import type { SupabaseClient } from "@supabase/supabase-js";

export const ADMIN_ANALYTICS_PAGE_SIZE = 1000;
export const ADMIN_ANALYTICS_MAX_ROWS = 200_000;

export async function readAdminAnalyticsSince(
  supabase: SupabaseClient,
  table: string,
  columns: string,
  sinceIso: string,
  options?: {
    timeColumn?: string;
    eventTypes?: readonly string[];
    pathLike?: string;
  }
): Promise<{ rows: Record<string, unknown>[]; error: string | null }> {
  const timeColumn = options?.timeColumn ?? "occurred_at";
  const rows: Record<string, unknown>[] = [];

  for (
    let from = 0;
    from < ADMIN_ANALYTICS_MAX_ROWS;
    from += ADMIN_ANALYTICS_PAGE_SIZE
  ) {
    let query = supabase
      .from(table)
      .select(columns)
      .gte(timeColumn, sinceIso)
      .order(timeColumn, { ascending: true })
      .range(from, from + ADMIN_ANALYTICS_PAGE_SIZE - 1);
    if (options?.eventTypes) {
      query = query.in("event_type", [...options.eventTypes]);
    }
    if (options?.pathLike) {
      query = query.like("path", options.pathLike);
    }
    const { data, error } = await query;
    if (error) return { rows, error: error.message };
    const page = (
      Array.isArray(data) ? data : []
    ) as unknown as Record<string, unknown>[];
    rows.push(...page);
    if (page.length < ADMIN_ANALYTICS_PAGE_SIZE) {
      return { rows, error: null };
    }
  }

  console.warn(
    `[SMOAC admin] ${table} range read hit ${ADMIN_ANALYTICS_MAX_ROWS} rows`
  );
  return { rows, error: null };
}
