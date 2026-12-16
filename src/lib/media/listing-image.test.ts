import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildTrainerAvatarHtml } from "@/lib/explore-map-clusters";
import { listingImageUrl } from "@/lib/media/listing-image";
import { stripTrainerInlineMedia } from "@/lib/profiles/strip-inline-profile-media";
import type { Trainer } from "@/types";

describe("listing images", () => {
  it("asks the app for a small photo instead of the original file", () => {
    const url = listingImageUrl(
      "https://abc.supabase.co/storage/v1/object/public/media/portrait.jpg",
      96
    );
    assert.equal(
      url,
      "/_next/image?url=https%3A%2F%2Fabc.supabase.co%2Fstorage%2Fv1%2Fobject%2Fpublic%2Fmedia%2Fportrait.jpg&w=96&q=75"
    );
  });

  it("refuses inline photo bytes", () => {
    assert.equal(listingImageUrl("data:image/jpeg;base64,aaaa", 96), null);
  });
});

describe("profiles without inline photos", () => {
  it("keeps the specialist and drops embedded photo bytes", () => {
    const trainer = stripTrainerInlineMedia({
      id: "ada",
      name: "Ada",
      image: "data:image/jpeg;base64,aaaa",
      heroImage: "https://cdn.example/hero.jpg",
      galleryImages: ["data:image/jpeg;base64,bbbb", "https://cdn.example/2.jpg"],
      gallery: [],
      clientTransformations: [],
    } as unknown as Trainer);

    assert.equal(trainer.name, "Ada");
    assert.equal(trainer.image, "https://cdn.example/hero.jpg");
    assert.deepEqual(trainer.galleryImages, ["https://cdn.example/2.jpg"]);
  });
});

describe("map pins", () => {
  it("hides initials until a pin photo fails, and starts that photo immediately", () => {
    const html = buildTrainerAvatarHtml(
      {
        id: "ada",
        name: "Ada Lovelace",
        image: "https://abc.supabase.co/storage/v1/object/public/media/a.jpg",
      } as Trainer,
      "explore-map-pin__avatar-img"
    );
    assert.match(html, /AL/);
    assert.match(html, /is-photo-pending/);
    assert.match(html, /loading="eager"/);
    assert.match(html, /fetchpriority="high"/);
    assert.match(html, /\/_next\/image\?/);
    assert.doesNotMatch(html, /loading="lazy"/);
    assert.doesNotMatch(html, /fetchpriority="low"/);
  });
});
