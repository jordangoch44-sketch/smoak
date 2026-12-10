import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Trainer } from "@/types";
import type { ExploreMapCluster } from "@/lib/explore-map-clusters";
import {
  buildExploreMapFacilityPinHtml,
  EXPLORE_FACILITY_MAX_LATITUDE_DELTA,
  EXPLORE_FACILITY_PIN_CAP,
  facilitiesFromApplePlaces,
  visibleFacilityPins,
} from "@/lib/explore-map-facilities";
import type { ExploreMapViewport } from "@/lib/explore-map-visible";

const VIEW: ExploreMapViewport = {
  north: 32.95,
  south: 32.9,
  east: -117.08,
  west: -117.16,
  centerLatitude: 32.922,
  centerLongitude: -117.118,
};

function clusterAt(
  latitude: number,
  longitude: number,
  workAddress: string
): ExploreMapCluster {
  const trainer = {
    id: "specialist",
    name: "Move True",
    workAddress,
  } as Trainer;
  return {
    id: "cluster-specialist",
    kind: "specialist",
    latitude,
    longitude,
    trainers: [trainer],
    primaryTrainer: trainer,
    count: 1,
    isMulti: false,
    locationLabel: "San Diego, CA",
  };
}

function place(
  id: string,
  latitude: number,
  longitude: number,
  address = "100 Other Ave, San Diego, CA 92126"
) {
  return {
    id,
    name: id,
    address,
    latitude,
    longitude,
  };
}

describe("Apple gym pins", () => {
  it("turns Apple fitness places into stable gym pins", () => {
    const facilities = facilitiesFromApplePlaces([
      {
        id: "abc",
        name: "  Iron Gym  ",
        formattedAddress: "100 Other Ave, San Diego, CA 92126, United States",
        latitude: 32.92,
        longitude: -117.12,
      },
      {
        id: "abc",
        name: "Iron Gym",
        formattedAddress: "100 Other Ave, San Diego, CA 92126",
        latitude: 32.92,
        longitude: -117.12,
      },
      {
        name: "",
        formattedAddress: "1 Skip St",
        latitude: 32.92,
        longitude: -117.12,
      },
    ]);

    assert.equal(facilities.length, 1);
    assert.equal(facilities[0]?.id, "apple:abc");
    assert.equal(facilities[0]?.name, "Iron Gym");
    assert.equal(facilities[0]?.address, "100 Other Ave, San Diego, CA 92126");
  });

  it("hides gyms until the map is zoomed in", () => {
    const places = [place("gym", 32.922, -117.118)];
    assert.deepEqual(
      visibleFacilityPins({
        places,
        clusters: [],
        latitudeDelta: EXPLORE_FACILITY_MAX_LATITUDE_DELTA + 0.01,
        viewport: VIEW,
      }),
      []
    );
    assert.equal(
      visibleFacilityPins({
        places,
        clusters: [],
        latitudeDelta: EXPLORE_FACILITY_MAX_LATITUDE_DELTA,
        viewport: VIEW,
      }).length,
      1
    );
  });

  it("drops a gym that shares a specialist address, including Way and Wy", () => {
    const pins = visibleFacilityPins({
      places: [
        place(
          "mira",
          32.93,
          -117.1,
          "9800 Mira Lee Wy, San Diego, CA 92126, USA"
        ),
        place("other", 32.925, -117.13, "400 Different Rd, San Diego, CA 92126"),
      ],
      clusters: [
        clusterAt(
          32.92135,
          -117.11747,
          "9800 Mira Lee Way, San Diego, California 92126"
        ),
      ],
      latitudeDelta: 0.04,
      viewport: VIEW,
    });

    assert.deepEqual(
      pins.map((pin) => pin.id),
      ["other"]
    );
  });

  it("drops a gym sitting on a specialist pin and keeps a farther gym", () => {
    const pins = visibleFacilityPins({
      places: [
        place("stacked", 32.9221, -117.1181, "10 Stack St, San Diego, CA 92126"),
        place("apart", 32.94, -117.1, "20 Apart St, San Diego, CA 92126"),
      ],
      clusters: [clusterAt(32.922, -117.118, "999 Solo Way, San Diego, CA 92126")],
      latitudeDelta: 0.04,
      viewport: VIEW,
    });

    assert.deepEqual(
      pins.map((pin) => pin.id),
      ["apart"]
    );
  });

  it("keeps the nearest gyms and ignores ones outside the view", () => {
    const places = Array.from({ length: EXPLORE_FACILITY_PIN_CAP + 4 }, (_, index) =>
      place(
        `gym-${index}`,
        32.922,
        -117.118 + index * 0.001,
        `${index} Far St, San Diego, CA 92126`
      )
    );
    places.push(place("outside", 33.2, -117.118, "1 Outside St, San Diego, CA 92101"));

    const pins = visibleFacilityPins({
      places,
      clusters: [],
      latitudeDelta: 0.04,
      viewport: VIEW,
    });

    assert.equal(pins.length, EXPLORE_FACILITY_PIN_CAP);
    assert.equal(pins[0]?.id, "gym-0");
    assert.equal(
      pins.some((pin) => pin.id === "outside"),
      false
    );
  });

  it("draws a dumbbell with no count badge", () => {
    const html = buildExploreMapFacilityPinHtml(
      place("apple:gym", 32.92, -117.12),
      true
    );
    assert.match(html, /explore-map-pin--facility/);
    assert.match(html, /explore-map-pin--selected/);
    assert.match(html, /data-pin-kind="facility"/);
    assert.match(html, /explore-map-pin__gym-icon/);
    assert.equal(html.includes("explore-map-pin__gym-word"), false);
    assert.equal(html.includes("explore-map-pin__badge"), false);
    assert.equal(html.includes("explore-map-pin__shadow"), false);
  });
});
