import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildAdminActivityCalendar } from "@/lib/admin-activity-calendar";

describe("admin activity calendar", () => {
  it("ends on today in Pacific time and keeps a zero for quiet days", () => {
    const now = new Date("2026-12-14T04:29:00.000Z");
    const calendar = buildAdminActivityCalendar({
      now,
      visits: [
        { occurredAt: "2026-12-14T04:00:00.000Z", visitorKey: "a" },
        { occurredAt: "2026-12-14T05:00:00.000Z", visitorKey: "a" },
        { occurredAt: "2026-12-05T20:00:00.000Z", visitorKey: "b" },
        { occurredAt: "2026-12-04T07:30:00.000Z", visitorKey: "c" },
      ],
      clicks: [
        { occurredAt: "2026-12-14T06:00:00.000Z", kind: "contact" },
        { occurredAt: "2026-12-05T21:00:00.000Z", kind: "booking" },
      ],
    });

    assert.equal(calendar.days.length, 10);
    assert.equal(calendar.days[0]?.date, "2026-12-04");
    assert.equal(calendar.days[9]?.date, "2026-12-13");
    assert.equal(calendar.days[0]?.views, 0);
    assert.equal(calendar.days[1]?.views, 1);
    assert.equal(calendar.days[1]?.clicks, 1);
    assert.equal(calendar.days[9]?.views, 2);
    assert.equal(calendar.days[9]?.clicks, 1);
    assert.equal(calendar.views, 3);
    assert.equal(calendar.clicks, 2);
    assert.equal(calendar.uniqueVisitors, 2);
    assert.equal(calendar.previousViews, 1);
    assert.equal(calendar.viewsPercentChange, 200);
  });

  it("does not invent a percent when the prior ten days had no views", () => {
    const calendar = buildAdminActivityCalendar({
      now: new Date("2026-12-14T04:29:00.000Z"),
      visits: [{ occurredAt: "2026-12-14T04:00:00.000Z", visitorKey: "a" }],
      clicks: [],
    });
    assert.equal(calendar.previousViews, 0);
    assert.equal(calendar.viewsPercentChange, null);
  });

  it("breaks one day into sources, pages, devices, and click types", () => {
    const calendar = buildAdminActivityCalendar({
      now: new Date("2026-12-14T04:29:00.000Z"),
      visits: [
        {
          occurredAt: "2026-12-14T04:00:00.000Z",
          visitorKey: "a",
          source: "Instagram",
          path: "/",
          device: "mobile",
          isNewVisitor: true,
        },
        {
          occurredAt: "2026-12-14T05:00:00.000Z",
          visitorKey: "b",
          source: "Instagram",
          path: "/explore",
          device: "desktop",
          isNewVisitor: false,
        },
        {
          occurredAt: "2026-12-13T04:00:00.000Z",
          visitorKey: "c",
          source: "Direct",
          path: "/",
          device: "mobile",
          isNewVisitor: false,
        },
      ],
      clicks: [
        {
          occurredAt: "2026-12-14T06:00:00.000Z",
          kind: "contact",
          surface: "Profile",
        },
        {
          occurredAt: "2026-12-14T06:10:00.000Z",
          kind: "booking",
          surface: "Profile",
        },
      ],
    });

    const today = calendar.days[9];
    assert.equal(today?.date, "2026-12-13");
    assert.equal(today?.views, 2);
    assert.equal(today?.uniqueVisitors, 2);
    assert.equal(today?.newVisitors, 1);
    assert.equal(today?.contactClicks, 1);
    assert.equal(today?.bookingClicks, 1);
    assert.equal(today?.clicks, 2);
    assert.equal(today?.viewsPercentChange, 100);
    assert.equal(today?.topSources[0]?.source, "Instagram");
    assert.equal(today?.topSources[0]?.sharePercent, 100);
    assert.equal(today?.devices.mobile, 1);
    assert.equal(today?.devices.desktop, 1);
    assert.deepEqual(
      today?.topPaths.map((row) => row.path).sort(),
      ["/", "/explore"]
    );
    assert.deepEqual(today?.topSurfaces, [{ surface: "Profile", count: 2 }]);
    assert.equal(calendar.days[8]?.views, 1);
  });

  it("can span thirty Pacific days and keeps older days in the prior window", () => {
    const now = new Date("2026-12-14T04:29:00.000Z");
    const calendar = buildAdminActivityCalendar({
      now,
      days: 30,
      visits: [
        { occurredAt: "2026-11-20T20:00:00.000Z", visitorKey: "early" },
        { occurredAt: "2026-11-01T20:00:00.000Z", visitorKey: "prior" },
        { occurredAt: "2026-12-14T04:00:00.000Z", visitorKey: "today" },
      ],
      clicks: [{ occurredAt: "2026-11-20T21:00:00.000Z", kind: "contact" }],
    });

    assert.equal(calendar.days.length, 30);
    assert.equal(calendar.days[0]?.date, "2026-11-14");
    assert.equal(calendar.days[29]?.date, "2026-12-13");
    assert.equal(calendar.days[6]?.date, "2026-11-20");
    assert.equal(calendar.days[6]?.views, 1);
    assert.equal(calendar.days[6]?.clicks, 1);
    assert.equal(calendar.days[29]?.views, 1);
    assert.equal(calendar.views, 2);
    assert.equal(calendar.previousViews, 1);
    assert.equal(calendar.viewsPercentChange, 100);
  });
});
