import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  resetFormRateLimits,
  takeFormRateLimit,
} from "@/lib/security/form-rate-limit";

describe("form rate limit", () => {
  it("blocks a form after the window is full", () => {
    resetFormRateLimits();
    const key = "support:test-ip";
    const first = takeFormRateLimit({
      key,
      limit: 2,
      windowMs: 60_000,
      now: 1_000,
    });
    const second = takeFormRateLimit({
      key,
      limit: 2,
      windowMs: 60_000,
      now: 1_100,
    });
    const third = takeFormRateLimit({
      key,
      limit: 2,
      windowMs: 60_000,
      now: 1_200,
    });
    assert.equal(first.ok, true);
    assert.equal(second.ok, true);
    assert.equal(third.ok, false);
    if (!third.ok) {
      assert.ok(third.retryAfterSeconds >= 1);
    }
  });
});
