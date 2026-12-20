import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  nextListingPhotoIndex,
  rubberBandScroll,
  stepListingPhotoSpring,
} from "@/lib/listing-photo-swipe";

describe("nextListingPhotoIndex", () => {
  it("advances on a short swipe that does not cross halfway", () => {
    const next = nextListingPhotoIndex({
      startIndex: 0,
      count: 3,
      dx: -28,
      velocity: -0.05,
      width: 160,
    });
    assert.equal(next, 1);
  });

  it("advances on a flick that barely moved", () => {
    const next = nextListingPhotoIndex({
      startIndex: 1,
      count: 3,
      dx: -8,
      velocity: -0.4,
      width: 160,
    });
    assert.equal(next, 2);
  });

  it("stays put on a small nudge", () => {
    const next = nextListingPhotoIndex({
      startIndex: 1,
      count: 3,
      dx: -6,
      velocity: 0,
      width: 160,
    });
    assert.equal(next, 1);
  });

  it("does not pass the ends", () => {
    assert.equal(
      nextListingPhotoIndex({
        startIndex: 0,
        count: 3,
        dx: 40,
        velocity: 0.5,
        width: 140,
      }),
      0
    );
    assert.equal(
      nextListingPhotoIndex({
        startIndex: 2,
        count: 3,
        dx: -40,
        velocity: -0.5,
        width: 140,
      }),
      2
    );
  });
});

describe("rubberBandScroll", () => {
  it("follows the finger between photos and resists past the ends", () => {
    assert.equal(rubberBandScroll(40, 200), 40);
    assert.ok(rubberBandScroll(-20, 200) < 0);
    assert.ok(rubberBandScroll(-20, 200) > -20);
    assert.ok(rubberBandScroll(230, 200) > 200);
    assert.ok(rubberBandScroll(230, 200) < 230);
  });
});

describe("stepListingPhotoSpring", () => {
  it("overshoots the next photo a little, then settles on it", () => {
    let x = 0;
    let v = 0;
    const target = 140;
    let peak = 0;
    let settled = false;
    for (let i = 0; i < 90 && !settled; i += 1) {
      const step = stepListingPhotoSpring({ x, v, target }, 1 / 60);
      x = step.x;
      v = step.v;
      peak = Math.max(peak, x);
      settled = step.settled;
    }
    assert.equal(settled, true);
    assert.equal(x, target);
    assert.ok(peak > target + 8, `peak ${peak} should bounce past ${target}`);
    assert.ok(peak < target + 40, `peak ${peak} should stay a little bounce`);
  });

  it("keeps a fast release on the chosen photo", () => {
    let x = 20;
    let v = 720;
    const target = 140;
    let peak = x;
    let settled = false;
    for (let i = 0; i < 120 && !settled; i += 1) {
      const step = stepListingPhotoSpring({ x, v, target }, 1 / 60);
      x = step.x;
      v = step.v;
      peak = Math.max(peak, x);
      settled = step.settled;
    }
    assert.equal(settled, true);
    assert.equal(x, target);
    assert.ok(peak < target + 70);
  });
});
