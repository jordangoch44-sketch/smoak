import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildAdminTrafficRange } from "@/lib/admin-traffic-range";

const NOW = new Date("2026-12-14T04:29:00.000Z");

describe("admin traffic range", () => {
  it("counts the last 7 Pacific days and compares them with the 7 before", () => {
    const range = buildAdminTrafficRange({
      now: NOW,
      days: 7,
      visits: [
        {
          occurredAt: "2026-12-14T04:00:00.000Z",
          visitorKey: "today",
          source: "Instagram",
          path: "/explore",
          device: "mobile",
          isNewVisitor: true,
        },
        {
          occurredAt: "2026-12-14T05:00:00.000Z",
          visitorKey: "today",
          source: "Direct",
          path: "/",
          device: "desktop",
          isNewVisitor: false,
        },
        {
          occurredAt: "2026-12-07T08:00:00.000Z",
          visitorKey: "edge",
          source: "Google",
          path: "/",
          device: "mobile",
          isNewVisitor: false,
        },
        {
          occurredAt: "2026-12-07T07:00:00.000Z",
          visitorKey: "prior",
          source: "Direct",
          path: "/",
          device: "mobile",
        },
        {
          occurredAt: "2026-11-29T20:00:00.000Z",
          visitorKey: "too-old",
          source: "Direct",
          path: "/",
          device: "desktop",
        },
      ],
      clicks: [
        { occurredAt: "2026-12-14T06:00:00.000Z", kind: "contact", surface: "Profile" },
        { occurredAt: "2026-12-07T07:00:00.000Z", kind: "booking", surface: "Profile" },
      ],
    });

    assert.equal(range.days, 7);
    assert.equal(range.views, 3);
    assert.equal(range.uniqueVisitors, 2);
    assert.equal(range.newVisitors, 1);
    assert.equal(range.prevViews, 1);
    assert.equal(range.viewsPercentChange, 200);
    assert.equal(range.contactClicks, 1);
    assert.equal(range.bookingClicks, 0);
    assert.equal(range.devices.mobile, 2);
    assert.equal(range.devices.desktop, 1);
    assert.equal(range.topSources[0]?.source, "Direct");
    assert.deepEqual(range.topSurfaces, [{ surface: "Profile", count: 1 }]);
  });

  it("does not invent a percent when the prior window was empty", () => {
    const range = buildAdminTrafficRange({
      now: NOW,
      days: 30,
      visits: [
        {
          occurredAt: "2026-12-14T04:00:00.000Z",
          visitorKey: "a",
          source: "Direct",
          path: "/",
          device: "mobile",
        },
      ],
      clicks: [],
    });
    assert.equal(range.days, 30);
    assert.equal(range.views, 1);
    assert.equal(range.prevViews, 0);
    assert.equal(range.viewsPercentChange, null);
  });
});
