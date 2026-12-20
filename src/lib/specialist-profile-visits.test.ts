import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  specialistProfileVisitPaths,
  visitPathsFromSpecialistProfile,
} from "@/lib/specialist-profile-visits";

describe("specialist profile visit paths", () => {
  it("counts the public slug and the internal id as the same profile", () => {
    const paths = specialistProfileVisitPaths({
      id: "jordan-msz5p0qn",
      slug: "otg-strength-and-performance",
      name: "OTG Strength & Performance",
      city: "San Diego",
    });

    assert.ok(paths.includes("/trainers/otg-strength-and-performance"));
    assert.ok(paths.includes("/trainers/jordan-msz5p0qn"));
  });

  it("reads the slug stored on the profile payload", () => {
    const paths = visitPathsFromSpecialistProfile({
      id: "jordan-msz5p0qn",
      display_name: "OTG Strength & Performance",
      city: "San Diego",
      profile_data: { slug: "otg-strength-and-performance", name: "OTG Strength & Performance" },
    });

    assert.ok(paths.includes("/trainers/otg-strength-and-performance"));
    assert.ok(paths.includes("/trainers/jordan-msz5p0qn"));
  });

  it("still counts the id path when no slug is stored", () => {
    const paths = specialistProfileVisitPaths({
      id: "jordan-msz5p0qn",
      slug: null,
    });

    assert.deepEqual(paths, ["/trainers/jordan-msz5p0qn"]);
  });
});
