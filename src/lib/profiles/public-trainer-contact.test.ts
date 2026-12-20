import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  firstPrivateInquiryEmail,
  privateInquiryEmail,
} from "@/lib/inquiry/inquiry-destination";
import {
  toPublicOverrides,
  toPublicTrainer,
} from "@/lib/profiles/public-trainer-contact";
import { buildTrainerProfileJsonLd } from "@/lib/seo/trainer-json-ld";
import { SUPPORT_EMAIL } from "@/lib/site-contact";
import type { Trainer } from "@/types";

function trainer(extra: Record<string, unknown> = {}): Trainer {
  return {
    id: "trainer-1",
    name: "Avery Cole",
    profession: "Personal Training",
    title: "Coach",
    location: "San Diego",
    city: "San Diego",
    neighborhood: "Mira Mesa",
    serviceArea: [],
    zipCode: "92126",
    latitude: 32.92,
    longitude: -117.14,
    specialty: ["Strength"],
    gender: "",
    pricePerSession: 120,
    rating: 4.8,
    reviewCount: 3,
    galleryImages: [],
    image: "",
    heroImage: "",
    bio: "Strength coach in San Diego.",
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
    ...extra,
  } as Trainer;
}

describe("public trainer contact", () => {
  it("drops trainer and support addresses from the public profile", () => {
    const published = toPublicTrainer(
      trainer({
        email: "avery@studio.example",
        contactEmail: SUPPORT_EMAIL,
        notifyEmail: "hidden@studio.example",
      }),
      true
    );
    const json = JSON.stringify(published);
    assert.equal(published.acceptsInquiries, true);
    assert.equal("email" in published, false);
    assert.equal(json.includes("avery@studio.example"), false);
    assert.equal(json.includes(SUPPORT_EMAIL), false);
    assert.equal(json.includes("hidden@studio.example"), false);
    assert.equal(published.name, "Avery Cole");
  });

  it("marks a profile without a destination as closed", () => {
    const published = toPublicTrainer(trainer(), false);
    assert.equal(published.acceptsInquiries, false);
    assert.equal(JSON.stringify(published).includes("@"), false);
  });

  it("removes contact email from public overrides and keeps the listing copy", () => {
    const overrides = toPublicOverrides({
      email: "avery@studio.example",
      phone: "6195550100",
      bio: "Strength coach in San Diego.",
    });
    assert.equal(overrides.email, undefined);
    assert.equal(overrides.phone, "6195550100");
    assert.equal(overrides.bio, "Strength coach in San Diego.");
    assert.equal(JSON.stringify(overrides).includes("avery@studio.example"), false);
  });

  it("keeps structured data free of contact addresses", () => {
    const jsonLd = buildTrainerProfileJsonLd(
      trainer({
        email: SUPPORT_EMAIL,
        contactEmail: "avery@studio.example",
      })
    );
    const json = JSON.stringify(jsonLd);
    assert.equal("email" in jsonLd, false);
    assert.equal("contactPoint" in jsonLd, false);
    assert.equal(json.includes(SUPPORT_EMAIL), false);
    assert.equal(json.includes("avery@studio.example"), false);
    assert.equal(jsonLd.name, "Avery Cole");
  });
});

describe("trainer inquiry destination", () => {
  it("uses the trainer inbox and never the support address", () => {
    assert.equal(
      firstPrivateInquiryEmail([
        "",
        SUPPORT_EMAIL,
        "Avery@Studio.example",
      ]),
      "avery@studio.example"
    );
    assert.equal(privateInquiryEmail(SUPPORT_EMAIL), null);
    assert.equal(firstPrivateInquiryEmail([SUPPORT_EMAIL, "  "]), null);
    assert.equal(firstPrivateInquiryEmail([null, undefined]), null);
  });
});
