import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  ADMIN_ANALYTICS_PAGE_SIZE,
  readAdminAnalyticsSince,
} from "@/lib/admin-analytics-rows";

function mockClient(pages: Array<Array<Record<string, unknown>>>): {
  client: SupabaseClient;
  ranges: Array<[number, number]>;
} {
  const ranges: Array<[number, number]> = [];
  const client = {
    from() {
      const query = {
        select() {
          return query;
        },
        gte() {
          return query;
        },
        order() {
          return query;
        },
        in() {
          return query;
        },
        like() {
          return query;
        },
        range(from: number, to: number) {
          ranges.push([from, to]);
          const pageIndex = Math.floor(from / ADMIN_ANALYTICS_PAGE_SIZE);
          return Promise.resolve({
            data: pages[pageIndex] ?? [],
            error: null,
          });
        },
      };
      return query;
    },
  } as unknown as SupabaseClient;

  return { client, ranges };
}

describe("admin analytics row paging", () => {
  it("keeps reading until a short page so totals can pass 1,000", async () => {
    const first = Array.from({ length: ADMIN_ANALYTICS_PAGE_SIZE }, (_, i) => ({
      occurred_at: `2026-12-19T00:00:${String(i % 60).padStart(2, "0")}.000Z`,
    }));
    const second = [{ occurred_at: "2026-12-20T00:00:00.000Z" }];
    const { client, ranges } = mockClient([first, second]);

    const result = await readAdminAnalyticsSince(
      client,
      "site_visits",
      "occurred_at",
      "2026-12-11T08:00:00.000Z"
    );

    assert.equal(result.error, null);
    assert.equal(result.rows.length, ADMIN_ANALYTICS_PAGE_SIZE + 1);
    assert.deepEqual(ranges, [
      [0, 999],
      [1000, 1999],
    ]);
  });
});
