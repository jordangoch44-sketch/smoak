import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { EMPTY_TRAINER_FILTERS, filterExploreTrainersInArea } from "@/lib/explore";
import { resolveSearchBarDisplayQuery } from "@/lib/explore-active-filters";
import { resolveDefaultExploreSearchArea } from "@/lib/explore-location-filters";
import {
  interpretMarketplaceQuery,
  rankMarketplaceSearchHits,
} from "@/lib/marketplace-search";
import { applySearchQueryToExploreState } from "@/lib/search-query-parser";
import { trainerSessionPriceOverlapsFilter } from "@/lib/session-price";
import type { Trainer } from "@/types";

/** Rancho Peñasquitos / 92129 — the selected marketplace location. */
const PQ = { latitude: 32.9595, longitude: -117.0583 };

function trainer(partial: Partial<Trainer> & Pick<Trainer, "id" | "name">): Trainer {
  return {
    profession: "Personal Training",
    title: "Coach",
    location: "San Diego",
    city: "San Diego",
    neighborhood: "Rancho Peñasquitos",
    serviceArea: [],
    zipCode: "92129",
    latitude: PQ.latitude,
    longitude: PQ.longitude,
    specialty: [],
    gender: "",
    pricePerSession: 120,
    pricePerSessionMin: 120,
    pricePerSessionMax: 120,
    rating: 4.8,
    reviewCount: 12,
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
    trainingOptions: ["one-on-one"],
    serviceType: "in-person",
    travelToClients: "no",
    ...partial,
  };
}

const otg = trainer({
  id: "otg",
  name: "OTG Strength & Performance",
  specialistPersonName: "Jordan Gochenour",
  specialistFirstName: "Jordan",
  title: "Strength coach",
  neighborhood: "Scripps Ranch",
  zipCode: "92131",
  latitude: 32.8998,
  longitude: -117.0815,
  specialty: ["Strength Coaching", "HYROX"],
  pricePerSession: 180,
  pricePerSessionMin: 140,
  pricePerSessionMax: 180,
  bio: "I grew up visiting Mission Valley.",
});

const jordanNear = trainer({
  id: "jordan-near",
  name: "Peak Form Training",
  specialistPersonName: "Jordan Alvarez",
  specialistFirstName: "Jordan",
  title: "Personal Trainer",
  specialty: ["Weight Loss"],
  sponsored: true,
  pricePerSession: 90,
  pricePerSessionMin: 90,
  pricePerSessionMax: 90,
  bio: "Clients sometimes mention jordan gochenour.",
});

const otgFitness = trainer({
  id: "otg-fitness",
  name: "OTG Fitness",
  specialistPersonName: "Taylor Brooks",
  specialistFirstName: "Taylor",
  title: "Personal Trainer",
  specialty: ["Weight Loss"],
  neighborhood: "Mira Mesa",
  zipCode: "92126",
  latitude: 32.9098,
  longitude: -117.1386,
});

const boxingCoach = trainer({
  id: "boxing-coach",
  name: "Vega Boxing",
  specialistPersonName: "Alicia Vega",
  title: "Boxing Coach",
  specialty: ["Boxing"],
  neighborhood: "Mira Mesa",
  zipCode: "92126",
  latitude: 32.9098,
  longitude: -117.1386,
  serviceArea: ["Mira Mesa", "Miramar"],
});

const boxingTrainer = trainer({
  id: "boxing-trainer",
  name: "Hale Combat",
  specialistPersonName: "Chris Hale",
  title: "Boxing Trainer",
  specialty: ["Boxing"],
});

const boxingBio = trainer({
  id: "boxing-bio",
  name: "Weekend Lifts",
  specialistPersonName: "Sam Bio",
  specialty: ["Weight Loss"],
  bio: "I enjoy watching boxing on weekends.",
});

const rita = trainer({
  id: "rita",
  name: "Morales Boxing",
  specialistPersonName: "Rita Morales",
  title: "Boxing Coach",
  specialty: ["Boxing"],
  neighborhood: "Rancho Bernardo",
  zipCode: "92127",
  latitude: 33.0214,
  longitude: -117.0964,
  serviceArea: ["Miramar"],
});

const ptKnee = trainer({
  id: "pt-knee",
  name: "Dr. Priya Shah",
  specialistPersonName: "Priya Shah",
  profession: "Physical Therapy",
  title: "Knee pain and sports rehab",
  specialty: ["Corrective Exercise"],
  neighborhood: "Mira Mesa",
  zipCode: "92126",
  latitude: 32.9098,
  longitude: -117.1386,
  certifications: [{ name: "DPT", issuer: "State", year: 2016 }],
  pricePerSession: 150,
  pricePerSessionMin: 130,
  pricePerSessionMax: 150,
});

const ptGeneral = trainer({
  id: "pt-general",
  name: "Dr. Owen Blake",
  specialistPersonName: "Owen Blake",
  profession: "Physical Therapy",
  title: "Orthopedic physical therapy",
  specialty: ["Mobility"],
  sponsored: true,
  certifications: [{ name: "DPT", issuer: "State", year: 2014 }],
  pricePerSession: 160,
  pricePerSessionMin: 140,
  pricePerSessionMax: 160,
});

const ptKearny = trainer({
  id: "pt-kearny",
  name: "Dr. June Park",
  specialistPersonName: "June Park",
  profession: "Physical Therapy",
  title: "Physical therapist",
  specialty: ["Corrective Exercise"],
  neighborhood: "Kearny Mesa",
  zipCode: "92123",
  latitude: 32.7323,
  longitude: -117.1381,
  certifications: [{ name: "DPT", issuer: "State", year: 2018 }],
});

const kneeBio = trainer({
  id: "knee-bio",
  name: "Riley Chen",
  specialistPersonName: "Riley Chen",
  title: "Personal Trainer",
  specialty: ["Weight Loss"],
  bio: "I had knee pain once and worked around it.",
});

const helen = trainer({
  id: "helen",
  name: "Helen Cho Nutrition",
  specialistPersonName: "Helen Cho",
  profession: "Nutrition & Dietetics",
  title: "Registered Dietitian",
  specialty: ["Nutrition Coaching"],
  certifications: [{ name: "RD", issuer: "Academy of Nutrition", year: 2014 }],
  resultsSnapshot: ["Registered Dietitian"],
  pricePerSession: 130,
  pricePerSessionMin: 130,
  pricePerSessionMax: 130,
});

const ben = trainer({
  id: "ben",
  name: "Ben Park Nutrition",
  specialistPersonName: "Ben Park",
  profession: "Nutrition & Dietetics",
  title: "Nutritionist",
  specialty: ["Nutrition Coaching", "Weight Loss"],
  bio: "Nutrition coach focused on practical meal planning.",
  pricePerSession: 70,
  pricePerSessionMin: 70,
  pricePerSessionMax: 70,
});

const referBio = trainer({
  id: "refer-bio",
  name: "Alex Refer",
  specialistPersonName: "Alex Refer",
  title: "Personal Trainer",
  specialty: ["Weight Loss"],
  bio: "I refer clients to a dietitian when they need medical nutrition therapy.",
});

const miaLocal = trainer({
  id: "mia-local",
  name: "Mia Santos Studio",
  specialistPersonName: "Mia Santos",
  profession: "Pilates",
  title: "Reformer Pilates instructor",
  neighborhood: "Mira Mesa",
  zipCode: "92126",
  latitude: 32.9098,
  longitude: -117.1386,
});

const lenaLocal = trainer({
  id: "lena-local",
  name: "Lena Ortiz Studio",
  specialistPersonName: "Lena Ortiz",
  profession: "Pilates",
  title: "Mat Pilates",
});

const mia = trainer({
  id: "mia",
  name: "Mia Santos Studio",
  specialistPersonName: "Mia Santos",
  profession: "Pilates",
  title: "Reformer Pilates instructor",
  neighborhood: "Mission Valley",
  zipCode: "92108",
  latitude: 32.7719,
  longitude: -117.154,
});

const lena = trainer({
  id: "lena",
  name: "Lena Ortiz Studio",
  specialistPersonName: "Lena Ortiz",
  profession: "Pilates",
  title: "Mat Pilates",
  neighborhood: "Mission Valley",
  zipCode: "92108",
  latitude: 32.775,
  longitude: -117.15,
});

const pilatesTitle = trainer({
  id: "pilates-title",
  name: "Posture Lab",
  specialistPersonName: "Isla Romano",
  title: "Pilates instructor",
  specialty: ["Mobility"],
  neighborhood: "Mission Valley",
  zipCode: "92108",
  latitude: 32.78,
  longitude: -117.16,
});

const hyroxFan = trainer({
  id: "hyrox-fan",
  name: "Pat Fan Fitness",
  specialistPersonName: "Pat Fan",
  specialty: ["Weight Loss"],
  bio: "Big hyrox fan on the weekends.",
});

const gabe = trainer({
  id: "gabe",
  name: "Gabe Ruiz Running",
  specialistPersonName: "Gabe Ruiz",
  title: "Running Coach",
  specialty: ["Sports Performance"],
  bestFor: ["I train clients for a marathon, from a first 5K up."],
});

const marathonBio = trainer({
  id: "marathon-bio",
  name: "Casey Once",
  specialistPersonName: "Casey Once",
  specialty: ["Weight Loss"],
  bio: "I ran a marathon in college.",
});

const sportsMassage = trainer({
  id: "sports-massage",
  name: "Noah Blake Bodywork",
  specialistPersonName: "Noah Blake",
  profession: "Massage Therapy",
  title: "Sports massage therapist",
  specialty: ["Recovery"],
});

const generalMassage = trainer({
  id: "general-massage",
  name: "Kim Lee Massage",
  specialistPersonName: "Kim Lee",
  profession: "Massage Therapy",
  title: "Relaxation massage",
  specialty: ["Recovery"],
});

const muscleBio = trainer({
  id: "muscle-bio",
  name: "Drew Hale",
  specialistPersonName: "Drew Hale",
  specialty: ["Weight Loss"],
  bio: "Someday I want to build muscle.",
  sponsored: true,
});

const sam = trainer({
  id: "sam",
  name: "Sam Ortiz Training",
  specialistPersonName: "Sam Ortiz",
  title: "Personal Trainer",
  specialty: ["Weight Loss"],
  neighborhood: "Mira Mesa",
  zipCode: "92126",
  latitude: 32.9098,
  longitude: -117.1386,
  pricePerSession: 90,
  pricePerSessionMin: 85,
  pricePerSessionMax: 90,
  coachingStyle: ["Beginner Friendly"],
  bestFor: ["A trainer for beginners getting back in shape."],
  travelToClients: "yes",
  sessionExperience: ["In-home sessions"],
});

const overlap = trainer({
  id: "overlap",
  name: "Casey Budget",
  specialistPersonName: "Casey Budget",
  title: "Personal Trainer",
  specialty: ["Weight Loss"],
  pricePerSession: 120,
  pricePerSessionMin: 80,
  pricePerSessionMax: 120,
});

const noPrice = trainer({
  id: "no-price",
  name: "No Rate Trainer",
  specialistPersonName: "No Rate",
  title: "Personal Trainer",
  pricePerSession: 0,
  pricePerSessionMin: 0,
  pricePerSessionMax: 0,
});

const nina = trainer({
  id: "nina",
  name: "Nina Cho Online",
  specialistPersonName: "Nina Cho",
  title: "Online personal trainer",
  city: "Austin",
  neighborhood: "Downtown",
  zipCode: "78701",
  latitude: 30.2711,
  longitude: -97.7437,
  serviceType: "virtual",
  trainingOptions: ["online"],
  pricePerSession: 60,
  pricePerSessionMin: 60,
  pricePerSessionMax: 60,
});

const tara = trainer({
  id: "tara",
  name: "Tara Nguyen",
  specialistPersonName: "Tara Nguyen",
  title: "Personal Trainer",
  trainingOptions: ["one-on-one", "semi-private"],
});

const devon = trainer({
  id: "devon",
  name: "Devon Lane",
  specialistPersonName: "Devon Lane",
  title: "Personal Trainer",
  bio: "I love small group energy.",
});

const laBio = trainer({
  id: "la-bio",
  name: "Alex BioPlace",
  specialistPersonName: "Alex BioPlace",
  title: "Personal Trainer",
  city: "Los Angeles",
  neighborhood: "Santa Monica",
  zipCode: "90401",
  latitude: 34.0195,
  longitude: -118.4912,
  bio: "I grew up in Mira Mesa and I love training talk about Mission Valley and Miramar.",
});

const people = [
  otg,
  jordanNear,
  otgFitness,
  boxingCoach,
  boxingTrainer,
  boxingBio,
  rita,
  ptKnee,
  ptGeneral,
  ptKearny,
  kneeBio,
  helen,
  ben,
  referBio,
  miaLocal,
  lenaLocal,
  mia,
  lena,
  pilatesTitle,
  hyroxFan,
  gabe,
  marathonBio,
  sportsMassage,
  generalMassage,
  muscleBio,
  sam,
  overlap,
  noPrice,
  nina,
  tara,
  devon,
  laBio,
];

function run(query: string) {
  const applied = applySearchQueryToExploreState(query, {
    ...EMPTY_TRAINER_FILTERS,
  });
  const filters = { ...applied.filters, zipCode: "" };
  const display = resolveSearchBarDisplayQuery(
    query,
    filters,
    applied.residualQuery
  );
  const area = resolveDefaultExploreSearchArea(filters, PQ);
  const origin = area
    ? { latitude: area.latitude, longitude: area.longitude }
    : PQ;
  const result = filterExploreTrainersInArea(people, filters, display, origin, {
    radiusMiles: area?.radiusMiles ?? 7,
  });
  const ranked = display.trim()
    ? rankMarketplaceSearchHits(result.trainers, display, origin, filters)
    : result.trainers;
  return {
    ids: ranked.map((row) => row.id),
    filters,
    display,
  };
}

function top(ids: string[], count = 3): string[] {
  return ids.slice(0, count);
}

describe("marketplace search", () => {
  it("ranks a unique full name ahead of a closer sponsored partial", () => {
    const result = run("jordan gochenour");
    assert.equal(result.ids[0], "otg");
    assert.ok(result.ids.indexOf("jordan-near") > 0);
  });

  it("puts both first-name matches above a bio mention", () => {
    const result = run("jordan");
    assert.deepEqual(top(result.ids, 2).sort(), ["jordan-near", "otg"]);
  });

  it("ranks the exact business name ahead of a shorter OTG name", () => {
    const full = run("OTG Strength & Performance");
    assert.equal(full.ids[0], "otg");
    assert.equal(full.ids.includes("otg-fitness"), false);
    const and = run("otg strength and performance");
    assert.equal(and.ids[0], "otg");
    const partial = run("otg strength");
    assert.equal(partial.ids[0], "otg");
    const token = run("otg");
    assert.deepEqual(top(token.ids, 2).sort(), ["otg", "otg-fitness"]);
  });

  it("returns the same boxing specialists for coach and trainer", () => {
    const coach = run("boxing coach");
    const trainerQuery = run("boxing trainer");
    const boxingIds = ["boxing-coach", "boxing-trainer", "rita"];
    assert.deepEqual(top(coach.ids, 3).sort(), [...boxingIds].sort());
    assert.deepEqual(top(coach.ids, 3).sort(), top(trainerQuery.ids, 3).sort());
    assert.ok(coach.ids.indexOf("boxing-bio") > 2);
  });

  it("ranks profession and specialty ahead of a bio mention", () => {
    const hyrox = run("hyrox coach");
    assert.equal(hyrox.ids[0], "otg");
    assert.ok(hyrox.ids.indexOf("hyrox-fan") > 0);

    const muscle = run("build muscle");
    assert.equal(muscle.ids[0], "otg");
    assert.ok(muscle.ids.indexOf("muscle-bio") > 0);

    const massage = run("sports massage");
    assert.equal(massage.ids[0], "sports-massage");
    assert.ok(massage.ids.includes("general-massage"));
  });

  it("keeps dietitian and nutritionist credentials distinct", () => {
    const dietitian = run("dietitian");
    assert.equal(dietitian.ids[0], "helen");
    assert.equal(dietitian.ids.includes("ben"), false);
    assert.equal(dietitian.ids.includes("refer-bio"), false);

    const nutritionist = run("nutritionist");
    assert.equal(nutritionist.ids[0], "ben");
    assert.equal(nutritionist.ids.includes("helen"), false);
  });

  it("does not assign PT to only one profession", () => {
    const result = run("PT");
    assert.ok(result.ids.includes("pt-knee"));
    assert.ok(result.ids.includes("sam"));
    assert.equal(result.ids.includes("helen"), false);
    assert.equal(result.filters.profession, "");

    const therapist = run("physical therapist");
    assert.ok(therapist.ids.includes("pt-knee"));
    assert.equal(therapist.ids.includes("sam"), false);
  });

  it("prioritizes knee expertise within physical therapy", () => {
    const result = run("knee pain physical therapy");
    assert.equal(result.ids[0], "pt-knee");
    assert.ok(result.ids.includes("pt-general"));
    assert.equal(result.ids.includes("knee-bio"), false);
    assert.ok(result.ids.indexOf("pt-knee") < result.ids.indexOf("pt-general"));
  });

  it("ranks reformer pilates ahead of other pilates", () => {
    const result = run("reformer pilates");
    assert.equal(result.ids[0], "mia-local");
    assert.ok(result.ids.includes("lena-local"));
    assert.equal(result.ids.includes("mia"), false);
  });

  it("ranks a running coach ahead of a one-time marathon mention", () => {
    const result = run("train for a marathon");
    assert.equal(result.ids[0], "gabe");
    assert.ok(result.ids.indexOf("marathon-bio") > 0);
    const coach = run("running coach");
    assert.equal(coach.ids[0], "gabe");
  });

  it("normalizes case, spacing, accents, typos, and split words", () => {
    const typed = run("  PERSONAL   TRAINER  ");
    assert.ok(typed.ids.includes("sam"));
    assert.equal(typed.ids.includes("helen"), false);

    const typo = run("persnal trainer");
    assert.ok(typo.ids.includes("otg"));
    assert.ok(typo.ids.includes("sam"));

    const partial = run("personal tra");
    assert.ok(partial.ids.includes("otg"));

    const pilates = run("pilaties");
    assert.deepEqual(pilates.ids, run("pilates").ids);
    assert.ok(pilates.ids.includes("mia-local"));
    assert.equal(pilates.ids.includes("otg"), false);

    const nutrition = run("nutritonist");
    assert.equal(nutrition.ids[0], "ben");

    const hyrox = run("hy rox");
    assert.equal(hyrox.ids[0], "otg");

    const accented = run("personal trainer rancho peñasquitos");
    const plain = run("personal trainer rancho penasquitos");
    assert.equal(accented.filters.neighborhood, "Rancho Peñasquitos");
    assert.equal(plain.filters.neighborhood, "Rancho Peñasquitos");
    assert.ok(accented.ids.includes("boxing-trainer"));
    assert.equal(accented.ids.includes("la-bio"), false);
    assert.deepEqual(accented.ids, plain.ids);
  });

  it("uses the selected ZIP for near me and a typed ZIP or neighborhood for the search", () => {
    const near = run("trainer near me");
    assert.equal(near.filters.neighborhood, "");
    assert.ok(near.ids.includes("sam"));
    assert.equal(near.ids.includes("nina"), false);
    assert.equal(near.ids.includes("la-bio"), false);

    const zip = run("trainer 92129");
    assert.equal(zip.filters.neighborhood, "Rancho Peñasquitos");
    assert.ok(zip.ids.includes("boxing-trainer"));
    assert.equal(zip.ids.includes("la-bio"), false);
    assert.equal(zip.ids.includes("pt-kearny"), false);

    const mira = run("personal trainer mira mesa");
    assert.equal(mira.filters.neighborhood, "Mira Mesa");
    assert.ok(mira.ids.includes("sam"));
    assert.equal(mira.ids.includes("la-bio"), false);

    const miramar = run("boxing miramar");
    assert.equal(miramar.filters.neighborhood, "Miramar");
    assert.ok(miramar.ids.includes("boxing-coach"));
    assert.ok(miramar.ids.includes("rita"));
    assert.equal(miramar.ids.includes("la-bio"), false);
    assert.equal(miramar.ids.includes("boxing-bio"), false);

    const mission = run("pilates mission valley");
    assert.equal(mission.filters.neighborhood, "Mission Valley");
    assert.ok(mission.ids.includes("mia"));
    assert.equal(mission.ids.includes("otg"), false);

    const kearny = run("physical therapy kearny mesa");
    assert.equal(kearny.filters.neighborhood, "Kearny Mesa");
    assert.ok(kearny.ids.includes("pt-kearny"));
    assert.equal(kearny.ids.includes("pt-knee"), false);
  });

  it("applies in-home, online, small group, and session price only from profile fields", () => {
    const home = run("in home personal trainer");
    assert.ok(home.ids.includes("sam"));
    assert.equal(home.ids.includes("otg"), false);
    assert.equal(home.ids.includes("nina"), false);

    const online = run("online personal trainer");
    assert.ok(online.ids.includes("nina"));
    assert.equal(online.ids.includes("sam"), false);
    assert.equal(online.filters.serviceType, "virtual");

    const group = run("small group training");
    assert.ok(group.ids.includes("tara"));
    assert.equal(group.ids.includes("devon"), false);

    const budget = run("personal trainer under $100");
    assert.equal(budget.filters.priceMax, "100");
    assert.ok(budget.ids.includes("sam"));
    assert.ok(budget.ids.includes("jordan-near"));
    assert.ok(budget.ids.includes("overlap"));
    assert.equal(
      trainerSessionPriceOverlapsFilter(
        { pricePerSession: 130, pricePerSessionMin: 90, pricePerSessionMax: 130 },
        null,
        100
      ),
      false
    );
    assert.equal(budget.ids.includes("otg"), false);
    assert.equal(budget.ids.includes("no-price"), false);
    assert.equal(budget.ids.includes("nina"), false);
    assert.equal(budget.ids.includes("ben"), false);

    const weekend = run("weekend trainer");
    assert.ok(weekend.ids.includes("sam"));
    assert.ok(weekend.ids.includes("otg"));
    assert.equal(weekend.ids.includes("helen"), false);
  });

  it("ranks beginner and back-in-shape goals from specialties and stated experience", () => {
    const beginners = run("trainer for beginners");
    assert.equal(beginners.ids[0], "sam");
    const shape = run("get back in shape");
    assert.ok(shape.ids.includes("sam"));
    assert.ok(shape.ids.indexOf("jordan-near") >= 0);
    assert.ok(shape.ids.indexOf("jordan-near") < shape.ids.indexOf("sam") || shape.ids[0] === "jordan-near");
  });

  it("keeps specialists whose average session price sits inside the slider", () => {
    const priced = interpretMarketplaceQuery("$50 – $100");
    assert.equal(priced.priceMin, "50");
    assert.equal(priced.priceMax, "100");
    assert.equal(priced.requiredTerms.length, 0);

    const filters = {
      ...EMPTY_TRAINER_FILTERS,
      priceMin: "50",
      priceMax: "100",
    };
    const listed = [
      trainer({
        id: "in-band",
        name: "In Band",
        pricePerSession: 100,
        pricePerSessionMin: 85,
        pricePerSessionMax: 100,
      }),
      trainer({
        id: "above-band",
        name: "Above Band",
        pricePerSession: 120,
        pricePerSessionMin: 90,
        pricePerSessionMax: 120,
      }),
    ];
    const area = filterExploreTrainersInArea(
      listed,
      filters,
      "$50 – $100",
      PQ,
      { radiusMiles: 7 }
    );
    assert.deepEqual(
      area.trainers.map((row) => row.id),
      ["in-band"]
    );
  });

  it("treats empty and whitespace as browse, and punctuation or nonsense as no matches", () => {
    const empty = run("   ");
    assert.ok(empty.ids.length > 5);
    const noise = run("!!!");
    assert.deepEqual(noise.ids, []);
    const none = run("underwater basket weaving");
    assert.deepEqual(none.ids, []);
  });
});
