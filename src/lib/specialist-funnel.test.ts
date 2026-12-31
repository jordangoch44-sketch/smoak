import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildSpecialistFunnelJoinHref,
  pickSpecialistFunnelProof,
} from "@/lib/specialist-funnel";
import type { Trainer } from "@/types/trainer";

function trainer(partial: Partial<Trainer> & Pick<Trainer, "id" | "name">): Trainer {
  return {
    profession: "Personal Trainer",
    title: "Coach",
    location: "San Diego",
    city: "San Diego",
    neighborhood: "North Park",
    serviceArea: [],
    zipCode: "92104",
    latitude: 32.75,
    longitude: -117.13,
    specialty: [],
    gender: "",
    pricePerSession: 100,
    rating: 5,
    reviewCount: 0,
    galleryImages: [],
    image: "",
    heroImage: "",
    bio: "",
    bestFor: [],
    coachingStyle: [],
    whyClientsChoose: [],
    sessionExperience: [],
    gallery: [],
    clientTransformations: [],
    featured: false,
    certifications: [],
    reviews: [],
    social: {},
    ...partial,
  };
}

describe("buildSpecialistFunnelJoinHref", () => {
  it("opens specialist onboarding", () => {
    assert.equal(
      buildSpecialistFunnelJoinHref(),
      "/create-account?role=specialist"
    );
  });

  it("keeps ad campaign tags and drops unrelated params", () => {
    assert.equal(
      buildSpecialistFunnelJoinHref({
        utm_source: "meta",
        utm_medium: "paid",
        utm_campaign: "sd_specialists",
        fbclid: "abc",
        gclid: "xyz",
        code: "invite",
      }),
      "/create-account?role=specialist&utm_source=meta&utm_medium=paid&utm_campaign=sd_specialists&fbclid=abc&gclid=xyz"
    );
  });

  it("reads the first value when Next repeats a query key", () => {
    assert.equal(
      buildSpecialistFunnelJoinHref({
        utm_source: ["google", "meta"],
      }),
      "/create-account?role=specialist&utm_source=google"
    );
  });
});

describe("pickSpecialistFunnelProof", () => {
  it("prefers featured listings that have a photo", () => {
    const proof = pickSpecialistFunnelProof([
      trainer({ id: "a", name: "Alex", image: "/a.jpg" }),
      trainer({
        id: "b",
        name: "Blair",
        image: "/b.jpg",
        featured: true,
      }),
      trainer({ id: "c", name: "Casey" }),
    ]);

    assert.deepEqual(
      proof.map((row) => row.id),
      ["b", "a"]
    );
  });
});
