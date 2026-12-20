import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildSpecialistListAnalytics,
  formatInquiriesPer100Views,
  parseSpecialistListAnalyticsWindow,
  type SpecialistListAnalyticsIdentity,
} from "@/lib/admin-specialist-list-analytics";

const NOW = new Date("2026-12-10T21:00:00.000Z");
const DAY_MS = 24 * 60 * 60 * 1000;

const OTG_ID = "jordan-msz5p0qn";
const OTHER_ID = "north-studio-id";

const SPECIALISTS: SpecialistListAnalyticsIdentity[] = [
  {
    id: OTG_ID,
    name: "OTG",
    slug: "otg-strength-and-performance",
    city: "San Diego",
  },
  {
    id: OTHER_ID,
    name: "North Studio",
    slug: "north-studio",
    city: "Seattle",
  },
];

function at(daysAgo: number, extraMs = 0): string {
  return new Date(NOW.getTime() - daysAgo * DAY_MS + extraMs).toISOString();
}

function repeat<T>(count: number, item: T): T[] {
  return Array.from({ length: count }, () => item);
}

describe("admin specialist list analytics", () => {
  it("defaults the window to 7 days and accepts 30 days", () => {
    assert.equal(parseSpecialistListAnalyticsWindow(null), "7d");
    assert.equal(parseSpecialistListAnalyticsWindow("14d"), "7d");
    assert.equal(parseSpecialistListAnalyticsWindow("30d"), "30d");
  });

  it("shows 40 views, 3 inquiries, and 7.5 for OTG without changing another specialist", () => {
    const within = at(2);
    const rows = buildSpecialistListAnalytics({
      specialists: SPECIALISTS,
      visits: [
        ...repeat(30, {
          path: "/trainers/otg-strength-and-performance",
          occurredAt: within,
        }),
        ...repeat(10, {
          path: "/trainers/jordan-msz5p0qn",
          occurredAt: within,
        }),
        ...repeat(12, {
          path: "/trainers/north-studio",
          occurredAt: within,
        }),
        {
          path: "/trainers/otg-strength-and-performance",
          occurredAt: at(8),
        },
        { path: "/explore", occurredAt: within },
        {
          path: "/trainers/otg-strength-and-performance/extra",
          occurredAt: within,
        },
      ],
      inquiries: [
        ...repeat(3, { specialistId: OTG_ID, occurredAt: within }),
        { specialistId: OTHER_ID, occurredAt: within },
        { specialistId: OTG_ID, occurredAt: at(8) },
        { specialistId: "someone-else", occurredAt: within },
      ],
      window: "7d",
      now: NOW,
    });

    const otg = rows.find((row) => row.specialistId === OTG_ID);
    const other = rows.find((row) => row.specialistId === OTHER_ID);
    assert.ok(otg);
    assert.ok(other);
    assert.equal(otg.profileViews, 40);
    assert.equal(otg.inquiriesSubmitted, 3);
    assert.equal(otg.inquiriesPer100Views, 7.5);
    assert.equal(formatInquiriesPer100Views(otg.inquiriesPer100Views), "7.5");
    assert.equal(other.profileViews, 12);
    assert.equal(other.inquiriesSubmitted, 1);
    assert.equal(other.inquiriesPer100Views, 8.3);
  });

  it("keeps an older week out of the 7-day window and includes it in 30 days", () => {
    const rows7 = buildSpecialistListAnalytics({
      specialists: SPECIALISTS,
      visits: [
        {
          path: "/trainers/otg-strength-and-performance",
          occurredAt: at(7),
        },
        {
          path: "/trainers/otg-strength-and-performance",
          occurredAt: at(7, -1),
        },
      ],
      inquiries: [
        { specialistId: OTG_ID, occurredAt: at(7) },
        { specialistId: OTG_ID, occurredAt: at(7, -1) },
      ],
      window: "7d",
      now: NOW,
    });
    const week = rows7.find((row) => row.specialistId === OTG_ID);
    assert.equal(week?.profileViews, 1);
    assert.equal(week?.inquiriesSubmitted, 1);

    const rows30 = buildSpecialistListAnalytics({
      specialists: SPECIALISTS,
      visits: [
        {
          path: "/trainers/otg-strength-and-performance",
          occurredAt: at(8),
        },
        {
          path: "/trainers/north-studio",
          occurredAt: at(20),
        },
      ],
      inquiries: [{ specialistId: OTG_ID, occurredAt: at(8) }],
      window: "30d",
      now: NOW,
    });
    const monthOtg = rows30.find((row) => row.specialistId === OTG_ID);
    const monthOther = rows30.find((row) => row.specialistId === OTHER_ID);
    assert.equal(monthOtg?.profileViews, 1);
    assert.equal(monthOtg?.inquiriesSubmitted, 1);
    assert.equal(monthOther?.profileViews, 1);
    assert.equal(monthOther?.inquiriesSubmitted, 0);
  });

  it("does not assign OTG's public slug to a specialist who only shares the name", () => {
    const rows = buildSpecialistListAnalytics({
      specialists: [
        SPECIALISTS[0]!,
        {
          id: "copy-id",
          name: "OTG Strength & Performance",
          slug: null,
          city: "San Diego",
        },
      ],
      visits: repeat(40, {
        path: "/trainers/otg-strength-and-performance",
        occurredAt: at(1),
      }),
      inquiries: repeat(3, { specialistId: OTG_ID, occurredAt: at(1) }),
      window: "7d",
      now: NOW,
    });

    const otg = rows.find((row) => row.specialistId === OTG_ID);
    const copy = rows.find((row) => row.specialistId === "copy-id");
    assert.equal(otg?.profileViews, 40);
    assert.equal(otg?.inquiriesSubmitted, 3);
    assert.equal(otg?.inquiriesPer100Views, 7.5);
    assert.equal(copy?.profileViews, 0);
    assert.equal(copy?.inquiriesSubmitted, 0);
    assert.equal(copy?.inquiriesPer100Views, null);
    assert.equal(formatInquiriesPer100Views(null), "—");
  });
});
