import assert from "node:assert/strict";
import { describe, it, beforeEach } from "node:test";
import {
  attributionProfileFields,
  captureAttribution,
  readStoredAttribution,
  resetMetaTrackingGuardsForTests,
  trackPageView,
} from "@/lib/analytics/meta";

function installMemoryStorage() {
  const store = new Map<string, string>();
  const memory = {
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
    removeItem(key: string) {
      store.delete(key);
    },
    clear() {
      store.clear();
    },
  };
  Object.defineProperty(globalThis, "window", {
    value: {
      localStorage: memory,
      sessionStorage: memory,
      location: { pathname: "/", search: "" },
    },
    configurable: true,
  });
  Object.defineProperty(globalThis, "localStorage", {
    value: memory,
    configurable: true,
  });
}

describe("meta attribution capture", () => {
  beforeEach(() => {
    installMemoryStorage();
    resetMetaTrackingGuardsForTests();
  });

  it("stores first-touch once and updates last-touch on a new tagged visit", () => {
    captureAttribution(
      "?utm_source=instagram&utm_medium=paid&utm_campaign=spring&fbclid=abc"
    );
    const first = readStoredAttribution();
    assert.equal(first.first.utm_source, "instagram");
    assert.equal(first.first.fbclid, "abc");
    assert.equal(first.last.utm_campaign, "spring");

    captureAttribution("?utm_source=google&utm_medium=cpc&utm_campaign=brand");
    const next = readStoredAttribution();
    assert.equal(next.first.utm_source, "instagram");
    assert.equal(next.first.fbclid, "abc");
    assert.equal(next.last.utm_source, "google");
    assert.equal(next.last.utm_campaign, "brand");
    assert.equal(next.last.fbclid, null);
  });

  it("replaces an untagged first touch when a tagged visit arrives", () => {
    captureAttribution("");
    const organic = readStoredAttribution();
    assert.equal(organic.first.utm_source, null);
    assert.equal(organic.first.utm_campaign, null);

    captureAttribution(
      "?utm_source=instagram&utm_medium=paid&utm_campaign=specialist-recruiting"
    );
    const tagged = readStoredAttribution();
    assert.equal(tagged.first.utm_source, "instagram");
    assert.equal(tagged.first.utm_campaign, "specialist-recruiting");
    assert.equal(tagged.last.utm_source, "instagram");

    const fields = attributionProfileFields();
    assert.equal(fields.first_utm_source, "instagram");
    assert.equal(fields.first_utm_campaign, "specialist-recruiting");

    /* A later tagged visit must not displace the tagged first touch. */
    captureAttribution("?utm_source=google&utm_medium=cpc&utm_campaign=brand");
    const after = readStoredAttribution();
    assert.equal(after.first.utm_source, "instagram");
    assert.equal(after.last.utm_source, "google");
  });

  it("does not overwrite last-touch on an untagged visit", () => {
    captureAttribution("?utm_source=instagram&utm_campaign=spring");
    captureAttribution("");
    const stored = readStoredAttribution();
    assert.equal(stored.last.utm_source, "instagram");
    assert.equal(stored.last.utm_campaign, "spring");
  });

  it("stores nulls for organic landings", () => {
    captureAttribution("");
    const fields = attributionProfileFields();
    assert.equal(fields.first_utm_source, null);
    assert.equal(fields.last_fbclid, null);
    assert.ok(fields.first_seen_at);
  });

  it("ignores malformed search strings", () => {
    assert.doesNotThrow(() => captureAttribution("%"));
  });
});

describe("meta PageView guard", () => {
  beforeEach(() => {
    installMemoryStorage();
    resetMetaTrackingGuardsForTests();
  });

  it("does not throw when the pixel is unset", () => {
    assert.doesNotThrow(() => trackPageView("/explore"));
    assert.doesNotThrow(() => trackPageView("/explore"));
  });
});
