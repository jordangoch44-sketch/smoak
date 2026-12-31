import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { pickSpecialistJoinLiveCards } from "@/lib/specialist-join-landing";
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
    specialty: ["Strength"],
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

describe("pickSpecialistJoinLiveCards", () => {
  it("keeps only live listings with a photo and pricing", () => {
    const cards = pickSpecialistJoinLiveCards([
      trainer({ id: "a", name: "Alex", image: "/a.jpg", pricePerSession: 90 }),
      trainer({ id: "b", name: "Blair", image: "/b.jpg", pricePerSession: 0 }),
      trainer({ id: "c", name: "Casey", pricePerSession: 80 }),
    ]);

    assert.deepEqual(
      cards.map((card) => card.id),
      ["a"]
    );
    assert.equal(cards[0]?.href, "/trainers/a");
    assert.match(cards[0]?.priceLabel ?? "", /\$90/);
  });

  it("ranks cover photo and complete pricing first, and caps at 3", () => {
    const cards = pickSpecialistJoinLiveCards([
      trainer({ id: "a", name: "Alex", image: "/a.jpg" }),
      trainer({
        id: "b",
        name: "Blair",
        image: "/b.jpg",
        galleryImages: ["/b-cover.jpg"],
        pricePerSessionMin: 80,
        pricePerSessionMax: 120,
      }),
      trainer({ id: "c", name: "Casey", image: "/c.jpg" }),
      trainer({ id: "d", name: "Drew", image: "/d.jpg" }),
    ]);

    assert.equal(cards.length, 3);
    assert.equal(cards[0]?.id, "b");
  });
});
