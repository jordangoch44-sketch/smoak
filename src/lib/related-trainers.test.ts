import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { rankAlsoLikeTrainers } from "@/lib/related-trainers";
import type { Trainer } from "@/types";

function trainer(partial: Partial<Trainer> & Pick<Trainer, "id" | "name">): Trainer {
  return {
    profession: "Personal Training",
    title: "Coach",
    location: "San Diego",
    city: "San Diego",
    neighborhood: "Mira Mesa",
    serviceArea: [],
    zipCode: "92126",
    latitude: 32.72,
    longitude: -117.16,
    specialty: ["Strength"],
    gender: "",
    pricePerSession: 120,
    rating: 0,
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

describe("rankAlsoLikeTrainers", () => {
  const open = trainer({
    id: "open",
    name: "Open",
    specialty: ["Strength", "HIIT"],
  });

  const closer = trainer({
    id: "closer",
    name: "Closer",
    latitude: 32.75,
    specialty: ["Yoga"],
  });
  const tieMore = trainer({
    id: "tie-more",
    name: "Tie more",
    latitude: 32.8,
    specialty: ["strength", "hiit"],
  });
  const tieLess = trainer({
    id: "tie-less",
    name: "Tie less",
    latitude: 32.8,
    specialty: ["Strength"],
  });
  const farSameCity = trainer({
    id: "far-city",
    name: "Far city",
    latitude: 34,
    specialty: ["Strength"],
  });
  const outside = trainer({
    id: "outside",
    name: "Outside",
    city: "Phoenix",
    latitude: 33.45,
    longitude: -112.07,
    specialty: ["Strength", "HIIT"],
  });
  const unpinned = trainer({
    id: "unpinned",
    name: "Unpinned",
    latitude: Number.NaN,
    longitude: Number.NaN,
    specialty: ["Strength", "HIIT"],
  });

  const catalog = [open, closer, tieLess, outside, tieMore, farSameCity, unpinned];

  it("orders the area by distance, then shared specialties", () => {
    const ranked = rankAlsoLikeTrainers(open, catalog).map((row) => row.id);
    assert.deepEqual(ranked, [
      "closer",
      "tie-more",
      "tie-less",
      "far-city",
      "unpinned",
    ]);
  });

  it("skips people already shown and still fills the row", () => {
    const ranked = rankAlsoLikeTrainers(open, catalog, 2, ["closer"]).map(
      (row) => row.id
    );
    assert.deepEqual(ranked, ["tie-more", "tie-less"]);
  });

  it("uses the visitor's distance when they have a location", () => {
    const ranked = rankAlsoLikeTrainers(open, catalog, 8, [], {
      latitude: 34,
      longitude: -117.16,
    }).map((row) => row.id);
    assert.deepEqual(ranked, [
      "far-city",
      "unpinned",
      "tie-more",
      "tie-less",
      "closer",
    ]);
  });
});
