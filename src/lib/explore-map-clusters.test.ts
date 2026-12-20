import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Trainer } from "@/types";
import {
  buildExploreMapPinHtml,
  clusterTrainersForMap,
  clustersPinSignature,
  formatGymAddressChip,
  gymClusterAddressLabel,
  type ExploreMapCluster,
} from "@/lib/explore-map-clusters";
import {
  exploreMapCarouselSlides,
  visibleSpecialistSlides,
  type ExploreMapViewport,
} from "@/lib/explore-map-visible";

const GYM = "gym-equinox-mission-valley";
const OTHER_GYM = "gym-barrys-mission-valley";
const ADDRESS = "100 Gym Way, San Diego, CA 92108";

function trainer(
  partial: Pick<Trainer, "id" | "latitude" | "longitude"> & Partial<Trainer>
): Trainer {
  return {
    name: partial.name ?? partial.id,
    profession: "Personal Training",
    title: "Coach",
    location: "Mission Valley, San Diego",
    city: "San Diego",
    neighborhood: "Mission Valley",
    serviceArea: [],
    zipCode: "92108",
    specialty: [],
    gender: "",
    pricePerSession: 120,
    rating: 5,
    reviewCount: 4,
    galleryImages: [],
    image: `https://example.com/${partial.id}.jpg`,
    heroImage: "",
    bio: "",
    featured: false,
    certifications: [],
    reviews: [],
    ...partial,
  } as Trainer;
}

const VIEW: ExploreMapViewport = {
  north: 33,
  south: 32.5,
  east: -117,
  west: -117.4,
  centerLatitude: 32.77,
  centerLongitude: -117.15,
};

describe("shared gym pins", () => {
  it("shows one stacked dumbbell pin for three gym trainers and two headshot pins", () => {
    const gym = [0, 1, 2].map((index) =>
      trainer({
        id: `gym-${index}`,
        name: `Gym Trainer ${index}`,
        gymLocationId: GYM,
        latitude: 32.77 + index * 0.00002,
        longitude: -117.15,
        workAddress: ADDRESS,
        locationPrecision: "address",
      })
    );
    const standalones = [
      trainer({
        id: "solo-near",
        name: "Near Solo",
        latitude: 32.7703,
        longitude: -117.15,
        workAddress: ADDRESS,
        locationPrecision: "address",
      }),
      trainer({
        id: "solo-far",
        name: "Far Solo",
        latitude: 32.79,
        longitude: -117.16,
      }),
    ];

    const pins = clusterTrainersForMap([...gym, ...standalones], 1);
    const gymPins = pins.filter((pin) => pin.kind === "gym");
    const headshots = pins.filter((pin) => pin.kind === "specialist");

    assert.equal(pins.length, 3);
    assert.equal(gymPins.length, 1);
    assert.equal(headshots.length, 2);
    assert.equal(gymPins[0]?.count, 3);
    assert.deepEqual(
      headshots.map((pin) => pin.primaryTrainer.id).sort(),
      ["solo-far", "solo-near"]
    );
    assert.ok(headshots.every((pin) => pin.count === 1 && !pin.isMulti));

    const html = buildExploreMapPinHtml(gymPins[0]!, true);
    assert.match(html, /explore-map-pin--gym/);
    assert.match(html, /explore-map-pin--selected/);
    assert.match(html, /explore-map-pin__shadow/);
    assert.match(html, /explore-map-pin__gym-mark/);
    assert.match(html, /explore-map-pin__gym-word">GYM</);
    assert.match(html, /aria-label="3 specialists at this gym">3</);
    assert.doesNotMatch(html, /<img/);
    assert.doesNotMatch(html, /\+2/);
    assert.doesNotMatch(html, /Gym Way/);

    for (const pin of headshots) {
      const face = buildExploreMapPinHtml(pin);
      assert.match(face, /explore-map-pin--single/);
      assert.match(face, /<img/);
      assert.doesNotMatch(face, /explore-map-pin--gym/);
      assert.doesNotMatch(face, /explore-map-pin__badge/);
    }

    const roster = visibleSpecialistSlides(pins, VIEW);
    const gymCards = exploreMapCarouselSlides(gymPins[0]!, roster);
    assert.deepEqual(
      gymCards.map((slide) => slide.trainer.id),
      gymPins[0]!.trainers.map((person) => person.id)
    );
    assert.equal(gymCards.length, 3);
    assert.equal(gymCards[0]?.trainer.id, gymPins[0]?.primaryTrainer.id);
    assert.equal(gymCards[0]?.clusterId, gymPins[0]?.id);
    assert.ok(gymCards.every((slide) => slide.clusterId === gymPins[0]?.id));

    const headshotCards = exploreMapCarouselSlides(null, roster);
    assert.deepEqual(
      headshotCards.map((slide) => slide.trainer.id),
      roster.map((slide) => slide.trainer.id)
    );
    assert.equal(headshotCards.length, 5);
  });

  it("uses a dumbbell and a 1 badge, without a ghost, for one match", () => {
    const pins = clusterTrainersForMap([
      trainer({
        id: "only",
        gymLocationId: GYM,
        latitude: 32.77,
        longitude: -117.15,
        workAddress: ADDRESS,
      }),
      trainer({
        id: "solo",
        latitude: 32.78,
        longitude: -117.16,
      }),
    ]);
    const gym = pins.find((pin) => pin.kind === "gym");
    assert.ok(gym);
    assert.equal(gym.count, 1);
    assert.equal(gym.isMulti, false);
    const html = buildExploreMapPinHtml(gym);
    assert.match(html, /aria-label="1 specialist at this gym">1</);
    assert.match(html, /explore-map-pin__gym-mark/);
    assert.doesNotMatch(html, /explore-map-pin__shadow/);
    assert.equal(pins.filter((pin) => pin.kind === "specialist").length, 1);
  });

  it("hides a gym pin when filters leave it with zero matches", () => {
    const pins = clusterTrainersForMap([
      trainer({
        id: "solo-a",
        latitude: 32.77,
        longitude: -117.15,
      }),
      trainer({
        id: "solo-b",
        latitude: 32.8,
        longitude: -117.2,
      }),
    ]);
    assert.equal(
      pins.some((pin) => pin.kind === "gym" || pin.id === `gym:${GYM}`),
      false
    );
    assert.equal(pins.length, 2);
    assert.equal(exploreMapCarouselSlides(null, []).length, 0);
  });

  it("keeps distinct gyms separate at one address and within 500 feet", () => {
    const pins = clusterTrainersForMap([
      trainer({
        id: "equinox-a",
        gymLocationId: GYM,
        latitude: 32.77,
        longitude: -117.15,
        workAddress: ADDRESS,
        locationPrecision: "address",
      }),
      trainer({
        id: "equinox-b",
        gymLocationId: GYM,
        latitude: 32.7701,
        longitude: -117.1501,
        workAddress: "100 Gym Wy, San Diego, California 92108",
        locationPrecision: "address",
      }),
      trainer({
        id: "barrys-a",
        gymLocationId: OTHER_GYM,
        latitude: 32.7704,
        longitude: -117.15,
        workAddress: ADDRESS,
        locationPrecision: "address",
      }),
      trainer({
        id: "barrys-b",
        gymLocationId: OTHER_GYM,
        latitude: 32.7712,
        longitude: -117.1504,
        workAddress: ADDRESS,
        locationPrecision: "address",
      }),
    ]);
    const gyms = pins.filter((pin) => pin.kind === "gym");
    assert.equal(gyms.length, 2);
    assert.equal(pins.length, 2);
    const byId = new Map(gyms.map((pin) => [pin.gymLocationId, pin.count]));
    assert.equal(byId.get(GYM), 2);
    assert.equal(byId.get(OTHER_GYM), 2);
    for (const pin of gyms) {
      const html = buildExploreMapPinHtml(pin);
      assert.match(html, /explore-map-pin__shadow/);
      assert.match(html, />2</);
      assert.doesNotMatch(html, /\+1/);
    }
  });

  it("turns one confirmed street address into a gym pin", () => {
    const pins = clusterTrainersForMap([
      trainer({
        id: "otg",
        name: "OTG Strength & Performance",
        latitude: 32.9213517,
        longitude: -117.1174731,
        workAddress: "9800 Mira Lee Way, San Diego, California 92126",
        locationPrecision: "address",
      }),
      trainer({
        id: "move",
        name: "Move True",
        latitude: 32.92233,
        longitude: -117.11823,
        workAddress: "9800 Mira Lee Wy, San Diego, CA 92126, USA",
        locationPrecision: "address",
      }),
      trainer({
        id: "fit",
        name: "Project Fit",
        latitude: 32.92233,
        longitude: -117.11823,
        workAddress: "9800 Mira Lee Wy, San Diego, CA 92126, USA",
        locationPrecision: "address",
      }),
      trainer({
        id: "nearby-other",
        name: "Other Gym",
        latitude: 32.923,
        longitude: -117.118,
        workAddress: "9900 Different Ave, San Diego, CA 92126",
        locationPrecision: "address",
      }),
    ]);
    const gyms = pins.filter((pin) => pin.kind === "gym");
    const heads = pins.filter((pin) => pin.kind === "specialist");
    assert.equal(gyms.length, 1);
    assert.equal(gyms[0]?.count, 3);
    assert.deepEqual(
      gyms[0]?.trainers.map((person) => person.id).sort(),
      ["fit", "move", "otg"]
    );
    assert.equal(heads.length, 1);
    assert.equal(heads[0]?.primaryTrainer.id, "nearby-other");
    const html = buildExploreMapPinHtml(gyms[0]!);
    assert.match(html, /explore-map-pin--gym/);
    assert.match(html, /explore-map-pin__shadow/);
    assert.match(html, /aria-label="3 specialists at this gym">3</);
    assert.doesNotMatch(html, /\+2/);
  });

  it("keeps one confirmed address as a headshot", () => {
    const pins = clusterTrainersForMap([
      trainer({
        id: "solo-gym",
        latitude: 32.81,
        longitude: -117.15,
        workAddress: "7733 Othello Ave, San Diego, CA 92111",
        locationPrecision: "address",
      }),
    ]);
    assert.equal(pins.length, 1);
    assert.equal(pins[0]?.kind, "specialist");
    assert.doesNotMatch(buildExploreMapPinHtml(pins[0]!), /explore-map-pin--gym/);
  });

  it("still stacks nearby standalone specialists on one headshot pin", () => {
    const pins = clusterTrainersForMap([
      trainer({
        id: "near-a",
        name: "Avery",
        latitude: 32.77,
        longitude: -117.15,
        workAddress: "9 Side Street, San Diego, CA 92108",
      }),
      trainer({
        id: "near-b",
        name: "Blake",
        latitude: 32.7702,
        longitude: -117.1502,
        workAddress: "9 Side St, San Diego, CA 92108",
      }),
    ]);
    assert.equal(pins.length, 1);
    const pin = pins[0] as ExploreMapCluster;
    assert.equal(pin.kind, "specialist");
    assert.equal(pin.isMulti, true);
    assert.equal(pin.count, 2);
    const html = buildExploreMapPinHtml(pin);
    assert.match(html, /explore-map-pin--stack/);
    assert.match(html, /explore-map-pin__shadow/);
    assert.match(html, />\+1</);
    assert.match(html, /<img/);
    assert.doesNotMatch(html, /explore-map-pin--gym/);
  });

  it("keeps pin identity when a search returns the same specialists in a new order", () => {
    const ada = trainer({
      id: "ada",
      name: "Ada Lovelace",
      latitude: 32.77,
      longitude: -117.15,
    });
    const beau = trainer({
      id: "beau",
      name: "Beau Miles",
      latitude: 32.8,
      longitude: -117.2,
    });
    const forward = clusterTrainersForMap([ada, beau]);
    const backward = clusterTrainersForMap([beau, ada]);
    assert.deepEqual(
      forward.map((pin) => pin.id).sort(),
      backward.map((pin) => pin.id).sort()
    );
    assert.equal(clustersPinSignature(forward), clustersPinSignature(backward));

    const withExtra = clusterTrainersForMap([
      trainer({
        id: "cy",
        name: "Cy Grant",
        latitude: 32.75,
        longitude: -117.1,
      }),
      beau,
      ada,
    ]);
    const kept = withExtra
      .filter((pin) => pin.primaryTrainer.id !== "cy")
      .map((pin) => pin.id)
      .sort();
    assert.deepEqual(
      kept,
      forward.map((pin) => pin.id).sort()
    );
  });
});

describe("gym address chip", () => {
  it("uses the street and city, skipping a leading place name and country", () => {
    assert.equal(
      formatGymAddressChip("Equinox, 100 Gym Way, San Diego, CA 92108, USA"),
      "100 Gym Way, San Diego"
    );
    assert.equal(
      formatGymAddressChip("100 Gym Way, San Diego, California 92108, United States"),
      "100 Gym Way, San Diego"
    );
    assert.equal(formatGymAddressChip("7791 Herschel Ave"), "7791 Herschel Ave");
    assert.equal(formatGymAddressChip("Mission Valley"), null);
  });

  it("labels a gym pin and stays empty for a headshot pin", () => {
    const pins = clusterTrainersForMap([
      trainer({
        id: "gym-a",
        gymLocationId: GYM,
        latitude: 32.77,
        longitude: -117.15,
        workAddress: "100 Gym Way, San Diego, CA 92108",
      }),
      trainer({
        id: "solo",
        latitude: 32.8,
        longitude: -117.2,
        workAddress: "9 Side Street, San Diego, CA 92108",
      }),
    ]);
    const gym = pins.find((pin) => pin.kind === "gym");
    const headshot = pins.find((pin) => pin.kind === "specialist");
    assert.equal(gymClusterAddressLabel(gym), "100 Gym Way, San Diego");
    assert.equal(gymClusterAddressLabel(headshot), null);
    assert.equal(gymClusterAddressLabel(null), null);
  });
});
