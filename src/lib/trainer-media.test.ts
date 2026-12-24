import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  trainerClientResultPhotos,
  trainerHasClientResults,
} from "@/lib/trainer-media";

describe("trainer client results", () => {
  it("hides results when no photos were added", () => {
    assert.equal(
      trainerHasClientResults({
        membershipPlan: "platinum",
        clientTransformations: [],
      }),
      false
    );
  });

  it("ignores blank photo sources", () => {
    assert.deepEqual(
      trainerClientResultPhotos({
        membershipPlan: "platinum",
        clientTransformations: [
          { id: "a", src: "  ", alt: "Blank" },
          { id: "b", src: "https://example.com/result.jpg", alt: "Result" },
        ],
      }),
      [{ id: "b", src: "https://example.com/result.jpg", alt: "Result" }]
    );
  });

  it("shows results once photos exist", () => {
    assert.equal(
      trainerHasClientResults({
        membershipPlan: "free",
        clientTransformations: [
          { id: "a", src: "https://example.com/result.jpg", alt: "Result" },
        ],
      }),
      true
    );
  });
});
