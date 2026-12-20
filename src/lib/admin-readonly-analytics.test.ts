import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  analyticsTokensMatch,
  bearerTokenFromHeader,
  buildReadonlyAnalyticsPayload,
  parseAnalyticsDays,
  publicAreaLabel,
} from "@/lib/admin-readonly-analytics";

const NOW = new Date("2026-12-19T20:00:00.000Z");

describe("admin readonly analytics", () => {
  it("clamps the lookback window to 1-365 days", () => {
    assert.equal(parseAnalyticsDays(null), 30);
    assert.equal(parseAnalyticsDays("7"), 7);
    assert.equal(parseAnalyticsDays("0"), 1);
    assert.equal(parseAnalyticsDays("999"), 365);
    assert.equal(parseAnalyticsDays("nope"), 30);
  });

  it("reads a Bearer token and compares equal-length secrets", () => {
    assert.equal(bearerTokenFromHeader("Bearer abc123"), "abc123");
    assert.equal(bearerTokenFromHeader("Basic abc123"), null);
    assert.equal(analyticsTokensMatch("secret-token", "secret-token"), true);
    assert.equal(analyticsTokensMatch("secret-token", "other-token!"), false);
    assert.equal(analyticsTokensMatch("short", "much-longer-token"), false);
  });

  it("prefers neighborhood, then ZIP, then city for public area", () => {
    assert.equal(
      publicAreaLabel({ neighborhood: "North Park", zip: "92104", city: "San Diego" }),
      "North Park"
    );
    assert.equal(
      publicAreaLabel({ neighborhood: "  ", zip: "92104", city: "San Diego" }),
      "92104"
    );
    assert.equal(
      publicAreaLabel({ neighborhood: "", zip: "", city: "San Diego" }),
      "San Diego"
    );
  });

  it("builds aggregates without identity fields and skips UTM when unavailable", () => {
    const payload = buildReadonlyAnalyticsPayload({
      now: NOW,
      windowDays: 7,
      totals: {
        users: 20,
        specialists: 9,
        consumers: 9,
        specialist_profiles_completed: 8,
        specialist_profiles_live: 8,
        inquiries_total: 15,
        messages_total: 41,
        reviews_total: 1,
      },
      newInWindow: {
        users: 2,
        specialists: 1,
        consumers: 1,
        inquiries: 3,
        messages: 4,
      },
      roles: [
        {
          user_id: "user-specialist",
          role: "specialist",
          created_at: "2026-12-18T18:00:00.000Z",
        },
        {
          user_id: "user-client",
          role: "client",
          created_at: "2026-12-19T18:00:00.000Z",
        },
        {
          user_id: "user-admin",
          role: "owner_admin",
          created_at: "2026-12-19T19:00:00.000Z",
        },
      ],
      profiles: [
        {
          user_id: "user-specialist",
          created_at: "2026-12-18T18:00:00.000Z",
          specialist_neighborhood: "",
          client_neighborhood: "",
          client_zip_code: "",
          specialist_city: "San Diego",
          client_city: "",
          first_utm_source: "instagram",
          first_utm_campaign: "spring",
        },
        {
          user_id: "user-client",
          created_at: "2026-12-19T18:00:00.000Z",
          specialist_neighborhood: "",
          client_neighborhood: "",
          client_zip_code: "92101",
          specialist_city: "",
          client_city: "San Diego",
        },
      ],
      liveSpecialists: [
        {
          user_id: "user-specialist",
          neighborhood: "",
          zip_code: "92104",
          city: "San Diego",
          profession: "Personal Trainer",
        },
      ],
      utmAvailable: false,
    });

    const json = JSON.stringify(payload);
    for (const leak of [
      "user-specialist",
      "user-client",
      "user-admin",
      "email",
      "phone",
      "first_name",
      "latitude",
    ]) {
      assert.equal(json.includes(leak), false, leak);
    }

    assert.equal(payload.signups_by_source.length, 0);
    assert.equal(payload.recent_signups.length, 2);
    assert.equal(payload.recent_signups[0]?.user_type, "consumer");
    assert.equal(payload.recent_signups[0]?.area, "92101");
    assert.equal(payload.recent_signups[0]?.utm_source, null);
    assert.equal(payload.recent_signups[1]?.area, "92104");
    assert.equal(payload.specialists_by_area[0]?.area, "92104");
    assert.equal(payload.specialists_by_category[0]?.category, "Personal Trainer");
    assert.equal(payload.funnel.profile_completion_rate, 88.9);
    assert.equal(payload.signups_by_day.length, 7);
  });
});
