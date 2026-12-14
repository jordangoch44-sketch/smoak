import { getSearchMappingEntries, SEARCH_STOP_WORDS } from "@/data/search-query-mappings";
import { CITY_NEIGHBORHOODS, MARKETPLACE_CITIES } from "@/data/locations";
import { clampExplorePrice } from "@/lib/explore-price-range";
import { lookupLocalZipPlace } from "@/lib/geo/zip-place-names";
import { resolveTrainerProfessionCategory } from "@/lib/profession-category";
import {
  trainerOffersInHome,
  trainerOffersOnline,
  trainerOffersSmallGroup,
} from "@/lib/specialist-service-area";
import { sortTrainersByProximity, type UserGeoPoint } from "@/lib/trainer-proximity-sort";
import type { Trainer, TrainerFilters } from "@/types";

/**
 * Marketplace text search.
 * Profession, specialty, title, and credentials outrank bios.
 * Exact names outrank fuzzy guesses. Places come from structured fields only.
 */

const SCORE_EXACT = 1000;
const SCORE_PREFIX = 880;
const SCORE_PARTIAL = 740;
const SCORE_CREDENTIAL = 620;
const SCORE_PROFESSION = 560;
const SCORE_SPECIALTY = 540;
const SCORE_TITLE = 500;
const SCORE_AMBIGUOUS = 500;
const SCORE_FORMAT = 400;
const SCORE_EXPERIENCE = 300;
const SCORE_BIO = 140;
const SCORE_FUZZY = 90;
const TOPIC_BONUS = 80;

const ROLE_WORDS = new Set([
  "coach",
  "coaches",
  "instructor",
  "instructors",
  "specialist",
  "specialists",
  "train",
  "trainer",
  "trainers",
  "training",
]);

const TOPIC_WORDS = new Set([
  "beginner",
  "beginners",
  "endurance",
  "hyrox",
  "knee",
  "knees",
  "marathon",
  "muscle",
  "muscles",
  "reformer",
  "rehab",
  "rehabilitation",
  "running",
  "shape",
  "shoulder",
  "shoulders",
  "sports",
  "weight",
]);

/** Too common to require — they would hide the specialist the rest of the query found. */
const IGNORED_TOKENS = new Set(["pain", "pains"]);

/** Single-word categories that should not steal a business-name token ("OTG Strength"). */
const NAME_SAFE_WORDS = new Set([
  "boxing",
  "hyrox",
  "massage",
  "mobility",
  "nutrition",
  "pilates",
  "recovery",
  "rehab",
  "running",
  "sports",
  "strength",
  "weight",
  "yoga",
]);

const EXTRA_DICTIONARY = [
  "beginner",
  "boxing",
  "dietician",
  "dietitian",
  "hyrox",
  "marathon",
  "massage",
  "miramar",
  "muscle",
  "nutritionist",
  "penasquitos",
  "personal",
  "pilates",
  "reformer",
  "running",
  "shoulder",
  "strength",
  "therapist",
  "therapy",
  "trainer",
];

export type SearchCredential = "" | "dietitian" | "nutritionist";

export interface MarketplaceSearchIntent {
  matchNone: boolean;
  corrected: string;
  profession: string;
  specialty: string;
  city: string;
  neighborhood: string;
  gender: string;
  priceMin: string;
  priceMax: string;
  serviceType: "" | "virtual";
  inHome: boolean;
  smallGroup: boolean;
  credential: SearchCredential;
  ambiguousPt: boolean;
  topics: string[];
  requiredTerms: string[];
  /** Words kept in the search box after chips are applied. */
  residual: string;
  professionPhrases: string[];
  specialtyPhrases: string[];
}

const EMPTY_INTENT: MarketplaceSearchIntent = {
  matchNone: false,
  corrected: "",
  profession: "",
  specialty: "",
  city: "",
  neighborhood: "",
  gender: "",
  priceMin: "",
  priceMax: "",
  serviceType: "",
  inHome: false,
  smallGroup: false,
  credential: "",
  ambiguousPt: false,
  topics: [],
  requiredTerms: [],
  residual: "",
  professionPhrases: [],
  specialtyPhrases: [],
};

function fold(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/['']/g, "'")
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9'\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function nameKey(value: string): string {
  return fold(value)
    .replace(/\b(and|the)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function containsPhrase(text: string, phrase: string): boolean {
  const needle = phrase.trim();
  if (!needle || !text) return false;
  if (needle.includes(" ")) return text.includes(needle);
  return new RegExp(`(?:^|\\s)${escapeRegExp(needle)}(?:\\s|$)`).test(text);
}

function priceToken(value: number): string {
  return String(clampExplorePrice(value));
}

let dictionaryCache: Set<string> | null = null;

function searchDictionary(): Set<string> {
  if (dictionaryCache) return dictionaryCache;
  const words = new Set<string>(EXTRA_DICTIONARY);
  for (const entry of getSearchMappingEntries()) {
    for (const word of entry.phrase.split(" ")) {
      if (word.length >= 4) words.add(word);
    }
  }
  dictionaryCache = words;
  return words;
}

function damerau(a: string, b: string): number {
  const rows = a.length + 1;
  const cols = b.length + 1;
  const matrix: number[][] = Array.from({ length: rows }, () =>
    Array<number>(cols).fill(0)
  );
  for (let i = 0; i < rows; i += 1) matrix[i][0] = i;
  for (let j = 0; j < cols; j += 1) matrix[0][j] = j;
  for (let i = 1; i < rows; i += 1) {
    for (let j = 1; j < cols; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let next = Math.min(
        matrix[i - 1][j] + 1,
        matrix[i][j - 1] + 1,
        matrix[i - 1][j - 1] + cost
      );
      if (
        i > 1 &&
        j > 1 &&
        a[i - 1] === b[j - 2] &&
        a[i - 2] === b[j - 1]
      ) {
        next = Math.min(next, matrix[i - 2][j - 2] + 1);
      }
      matrix[i][j] = next;
    }
  }
  return matrix[a.length][b.length];
}

function correctToken(token: string, dictionary: Set<string>): string {
  if (token.length < 5 || dictionary.has(token) || /^\d+$/.test(token)) {
    return token;
  }
  let best = "";
  let bestDistance = 2;
  let ties = 0;
  for (const word of dictionary) {
    if (Math.abs(word.length - token.length) > 1) continue;
    const distance = damerau(token, word);
    if (distance === 0 || distance > 1) continue;
    if (distance < bestDistance) {
      best = word;
      bestDistance = distance;
      ties = 1;
    } else if (distance === bestDistance) {
      ties += 1;
    }
  }
  return ties === 1 ? best : token;
}

function correctQuery(normalized: string): string {
  const dictionary = searchDictionary();
  const words = normalized.replace(/\bp\s+t\b/g, "pt").split(" ").filter(Boolean);
  const joined: string[] = [];
  for (let i = 0; i < words.length; i += 1) {
    const next = words[i + 1];
    const combo = next ? words[i] + next : "";
    if (
      next &&
      dictionary.has(combo) &&
      !dictionary.has(words[i]) &&
      !dictionary.has(next)
    ) {
      joined.push(combo);
      i += 1;
      continue;
    }
    joined.push(words[i]);
  }
  const corrected = joined.map((word) => correctToken(word, dictionary));
  for (let i = 0; i < corrected.length - 1; i += 1) {
    const head = corrected[i];
    const tail = corrected[i + 1];
    if (
      head === "personal" &&
      tail.length >= 3 &&
      ("trainer".startsWith(tail) || "training".startsWith(tail))
    ) {
      corrected[i + 1] = "trainer";
    }
  }
  return corrected.join(" ");
}

function parentCity(placeName: string): string {
  const key = fold(placeName);
  for (const city of MARKETPLACE_CITIES) {
    const neighborhoods = CITY_NEIGHBORHOODS[city] ?? [];
    if (neighborhoods.some((neighborhood) => fold(neighborhood) === key)) {
      return city;
    }
  }
  return "";
}

function phrasesFor(
  kind: "profession" | "specialty",
  value: string
): string[] {
  const folded = fold(value);
  const phrases = getSearchMappingEntries()
    .filter((entry) => {
      if (entry.kind !== kind) return false;
      const label = kind === "profession" ? entry.profession : entry.specialty;
      return fold(label ?? "") === folded;
    })
    .map((entry) => entry.phrase);
  if (folded && !phrases.includes(folded)) phrases.push(folded);
  return phrases;
}

const CREDENTIAL_PHRASES: { phrase: string; credential: SearchCredential }[] = [
  { phrase: "registered dietitian", credential: "dietitian" },
  { phrase: "nutrition coach", credential: "nutritionist" },
  { phrase: "diet coach", credential: "nutritionist" },
  { phrase: "nutritionist", credential: "nutritionist" },
  { phrase: "dietitian", credential: "dietitian" },
  { phrase: "dietician", credential: "dietitian" },
];

function takePhrase(work: string, phrase: string): string {
  return work
    .replace(phrase, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function hasNameLikeLeftover(work: string, phrase: string): boolean {
  const rest = takePhrase(work, phrase)
    .split(" ")
    .filter((token) => token.length > 1);
  return rest.some(
    (token) =>
      !SEARCH_STOP_WORDS.has(token) &&
      !ROLE_WORDS.has(token) &&
      !TOPIC_WORDS.has(token)
  );
}

function extractPrice(work: string): {
  work: string;
  priceMin: string;
  priceMax: string;
} {
  let next = work;
  let priceMin = "";
  let priceMax = "";
  const take = (match: RegExpMatchArray, min: string, max: string) => {
    if (min) priceMin = min;
    if (max) priceMax = max;
    next = takePhrase(next, match[0]);
  };
  const between = next.match(/\bbetween\s+(\d{2,3})\s+and\s+(\d{2,3})\b/);
  if (between) {
    const a = Number(between[1]);
    const b = Number(between[2]);
    take(between, priceToken(Math.min(a, b)), priceToken(Math.max(a, b)));
  }
  if (!priceMin && !priceMax) {
    const range = next.match(/\b(?:from\s+)?(\d{2,3})\s+to\s+(\d{2,3})\b/);
    if (range) {
      const a = Number(range[1]);
      const b = Number(range[2]);
      take(range, priceToken(Math.min(a, b)), priceToken(Math.max(a, b)));
    }
  }
  if (!priceMax) {
    const under = next.match(
      /\b(?:under|below|less than|up to|max|at most|cheaper than)\s+(\d{2,3})\b/
    );
    if (under) take(under, "", priceToken(Number(under[1])));
  }
  if (!priceMin) {
    const over = next.match(
      /\b(?:over|above|more than|at least|min(?:imum)?)\s+(\d{2,3})\b/
    );
    if (over) take(over, priceToken(Number(over[1])), "");
  }
  /* Slider chip is "$50 – $100", which folds to "50 100". */
  if (!priceMin && !priceMax) {
    const pair = next.match(/\b(\d{2,3})\s+(\d{2,3})\b/);
    if (pair) {
      const a = Number(pair[1]);
      const b = Number(pair[2]);
      take(pair, priceToken(Math.min(a, b)), priceToken(Math.max(a, b)));
    }
  }
  next = next.replace(/\b(\d{2,3})\s*(?:dollars?|bucks)\b/g, " ");
  return { work: next.replace(/\s+/g, " ").trim(), priceMin, priceMax };
}

export function interpretMarketplaceQuery(raw: string): MarketplaceSearchIntent {
  const display = raw.trim();
  if (!display) return { ...EMPTY_INTENT };
  const normalized = fold(display);
  if (!normalized) return { ...EMPTY_INTENT, matchNone: true };

  let work = correctQuery(normalized);
  const intent: MarketplaceSearchIntent = {
    ...EMPTY_INTENT,
    corrected: work,
    topics: [],
    requiredTerms: [],
    professionPhrases: [],
    specialtyPhrases: [],
  };

  work = work.replace(/\bnear me\b/g, " ").replace(/\bnearby\b/g, " ");

  const zipMatch = work.match(/\b(\d{5})\b/);
  if (zipMatch) {
    const place = lookupLocalZipPlace(zipMatch[1]);
    if (place && place.state === "CA" && /^9(19|20|21)/.test(zipMatch[1])) {
      if ((MARKETPLACE_CITIES as readonly string[]).includes(place.placeName)) {
        intent.city = place.placeName;
      } else {
        intent.neighborhood = place.placeName;
        intent.city = parentCity(place.placeName) || "San Diego";
      }
    }
    work = takePhrase(work, zipMatch[1]);
  }

  if (/\b(in[-\s]?home|at home)\b/.test(work)) {
    intent.inHome = true;
    work = work.replace(/\b(in[-\s]?home|at home)\b/g, " ");
  }
  if (/\b(online|virtual|remote)\b/.test(work)) {
    intent.serviceType = "virtual";
    work = work.replace(/\b(online|virtual|remote)\b/g, " ");
  }
  if (/\b(small group|semi[-\s]?private|group training)\b/.test(work)) {
    intent.smallGroup = true;
    work = work.replace(/\b(small group|semi[-\s]?private|group training)\b/g, " ");
  }
  work = work.replace(/\bweekends?\b/g, " ");

  const priced = extractPrice(work);
  work = priced.work;
  intent.priceMin = priced.priceMin;
  intent.priceMax = priced.priceMax;
  work = work.replace(/\b\d{2,3}\b/g, " ").replace(/\s+/g, " ").trim();

  for (const entry of CREDENTIAL_PHRASES) {
    if (!containsPhrase(work, entry.phrase)) continue;
    intent.credential = entry.credential;
    work = takePhrase(work, entry.phrase);
    break;
  }

  const earlyTokens = work.split(" ").filter(Boolean);
  if (
    earlyTokens.includes("pt") &&
    earlyTokens
      .filter((token) => token !== "pt")
      .every(
        (token) =>
          TOPIC_WORDS.has(token) ||
          SEARCH_STOP_WORDS.has(token) ||
          ROLE_WORDS.has(token)
      )
  ) {
    intent.ambiguousPt = true;
    work = earlyTokens.filter((token) => token !== "pt").join(" ");
  }

  for (const entry of getSearchMappingEntries()) {
    if (!containsPhrase(work, entry.phrase)) continue;
    if (
      !entry.phrase.includes(" ") &&
      NAME_SAFE_WORDS.has(entry.phrase) &&
      hasNameLikeLeftover(work, entry.phrase)
    ) {
      continue;
    }
    if (entry.kind === "city" && !intent.city && entry.city) {
      intent.city = entry.city;
      work = takePhrase(work, entry.phrase);
    } else if (
      entry.kind === "neighborhood" &&
      !intent.neighborhood &&
      entry.neighborhood
    ) {
      intent.neighborhood = entry.neighborhood;
      if (entry.city) intent.city = entry.city;
      work = takePhrase(work, entry.phrase);
    } else if (entry.kind === "profession" && !intent.profession && entry.profession) {
      intent.profession = entry.profession;
      intent.professionPhrases = phrasesFor("profession", entry.profession);
      work = takePhrase(work, entry.phrase);
    } else if (entry.kind === "specialty" && !intent.specialty && entry.specialty) {
      intent.specialty = entry.specialty;
      intent.specialtyPhrases = phrasesFor("specialty", entry.specialty);
      work = takePhrase(work, entry.phrase);
    }
  }

  const female = work.match(/\b(?:female|woman|women)\b/);
  if (female) {
    intent.gender = "female";
    work = takePhrase(work, female[0]);
  } else {
    const male = work.match(/\b(?:male|man|men)\b/);
    if (male) {
      intent.gender = "male";
      work = takePhrase(work, male[0]);
    }
  }

  let tokens = work
    .split(" ")
    .filter(
      (token) =>
        token.length > 1 &&
        !SEARCH_STOP_WORDS.has(token) &&
        !IGNORED_TOKENS.has(token)
    );

  const categorized = Boolean(
    intent.profession ||
      intent.specialty ||
      intent.credential ||
      intent.ambiguousPt
  );
  if (!categorized && tokens.some((token) => token === "trainer" || token === "trainers")) {
    intent.profession = "Personal Training";
    intent.professionPhrases = phrasesFor("profession", "Personal Training");
    if (!intent.professionPhrases.includes("trainer")) {
      intent.professionPhrases.push("trainer");
    }
    tokens = tokens.filter((token) => token !== "trainer" && token !== "trainers");
  }

  const preference = intent.inHome || intent.smallGroup || intent.serviceType === "virtual";
  if (categorized || preference || intent.profession) {
    tokens = tokens.filter((token) => !ROLE_WORDS.has(token));
  }

  const topics: string[] = [];
  const required: string[] = [];
  for (const token of tokens) {
    if (TOPIC_WORDS.has(token) && (categorized || intent.profession || preference)) {
      topics.push(token);
    } else if (ROLE_WORDS.has(token) && (categorized || preference)) {
      continue;
    } else {
      required.push(token);
    }
  }

  intent.topics = topics;
  intent.requiredTerms = required;
  if (!intent.professionPhrases.length && intent.profession) {
    intent.professionPhrases = phrasesFor("profession", intent.profession);
  }
  if (!intent.specialtyPhrases.length && intent.specialty) {
    intent.specialtyPhrases = phrasesFor("specialty", intent.specialty);
  }

  const residual = [
    intent.credential,
    intent.ambiguousPt ? "pt" : "",
    intent.inHome ? "in home" : "",
    intent.smallGroup ? "small group" : "",
    intent.serviceType === "virtual" ? "online" : "",
    ...topics,
    ...required,
  ]
    .filter(Boolean)
    .join(" ");
  intent.residual = residual;
  return intent;
}

function blob(parts: Array<string | null | undefined>): string {
  return fold(parts.filter((part) => Boolean(part?.trim())).join(" "));
}

function strongText(trainer: Trainer): string {
  return blob([
    trainer.name,
    trainer.specialistPersonName,
    trainer.specialistFirstName,
    trainer.profession,
    trainer.title,
    ...(trainer.specialty ?? []),
    ...(trainer.certifications ?? []).map((item) => item.name),
  ]);
}

function experienceText(trainer: Trainer): string {
  return blob([
    ...(trainer.bestFor ?? []),
    ...(trainer.coachingStyle ?? []),
    ...(trainer.whyClientsChoose ?? []),
    ...(trainer.sessionExperience ?? []),
    ...(trainer.resultsSnapshot ?? []),
  ]);
}

function bioText(trainer: Trainer): string {
  return blob([
    trainer.bio,
    ...(trainer.reviews ?? []).map((review) => review.text),
  ]);
}

type Band = "strong" | "experience" | "bio";

function bandForPhrases(trainer: Trainer, phrases: string[]): Band | null {
  const strong = strongText(trainer);
  const experience = experienceText(trainer);
  const bio = bioText(trainer);
  if (phrases.some((phrase) => containsPhrase(strong, phrase))) return "strong";
  if (phrases.some((phrase) => containsPhrase(experience, phrase))) return "experience";
  if (phrases.some((phrase) => containsPhrase(bio, phrase))) return "bio";
  return null;
}

function scoreBand(band: Band, strongScore: number): number {
  if (band === "strong") return strongScore;
  if (band === "experience") return SCORE_EXPERIENCE;
  return SCORE_BIO;
}

function identityTokens(trainer: Trainer): Set<string> {
  const text = nameKey(
    [trainer.name, trainer.specialistPersonName, trainer.specialistFirstName]
      .filter(Boolean)
      .join(" ")
  );
  return new Set(text.split(" ").filter(Boolean));
}

function identityScore(trainer: Trainer, intent: MarketplaceSearchIntent): number {
  if (!intent.requiredTerms.length) return 0;
  const query = nameKey(intent.requiredTerms.join(" "));
  if (!query) return 0;
  const names = [trainer.name, trainer.specialistPersonName, trainer.specialistFirstName]
    .filter((part): part is string => Boolean(part?.trim()))
    .map((part) => nameKey(part));
  if (names.some((name) => name === query)) return SCORE_EXACT;
  if (
    query.length >= 3 &&
    names.some((name) => name.startsWith(`${query} `))
  ) {
    return SCORE_PREFIX;
  }
  const tokens = identityTokens(trainer);
  if (
    intent.requiredTerms.length > 0 &&
    intent.requiredTerms.every((term) => tokens.has(term))
  ) {
    return intent.requiredTerms.length > 1 ? SCORE_PREFIX : SCORE_PARTIAL;
  }
  return 0;
}

function coverTerms(trainer: Trainer, terms: string[]): Band | "fuzzy" | null {
  if (!terms.length) return "strong";
  let weakest: Band | "fuzzy" | null = "strong";
  const rank: Record<string, number> = { strong: 3, experience: 2, bio: 1, fuzzy: 0 };
  const strong = strongText(trainer);
  const experience = experienceText(trainer);
  const bio = bioText(trainer);
  const dictionary = searchDictionary();
  for (const term of terms) {
    let band: Band | "fuzzy" | null = null;
    if (containsPhrase(strong, term)) band = "strong";
    else if (containsPhrase(experience, term)) band = "experience";
    else if (containsPhrase(bio, term)) band = "bio";
    else if (term.length >= 5) {
      const tokens = `${strong} ${experience}`.split(" ").filter((token) => token.length >= 5);
      if (tokens.some((token) => token !== term && damerau(token, term) === 1 && dictionary.has(term))) {
        band = "fuzzy";
      }
    }
    if (!band) return null;
    if (rank[band] < rank[weakest ?? "strong"]) weakest = band;
  }
  return weakest;
}

function credentialMatch(trainer: Trainer, credential: SearchCredential): boolean {
  const text = strongText(trainer);
  if (credential === "dietitian") {
    return (
      /\b(dietitians?|dieticians?|registered dietitian)\b/.test(text) ||
      /\b(rd|rdn|ldn)\b/.test(text)
    );
  }
  if (credential === "nutritionist") {
    return /\bnutritionists?\b/.test(text) || /\bnutrition coach\b/.test(text);
  }
  return false;
}

function matchesAmbiguousPt(trainer: Trainer): boolean {
  const profession = resolveTrainerProfessionCategory(trainer);
  if (profession === "Physical Therapy" || profession === "Personal Training") {
    return true;
  }
  return /\b(pt|dpt|cpt|mpt|rpt|pta)\b/.test(strongText(trainer));
}

function categoryScore(trainer: Trainer, intent: MarketplaceSearchIntent): number {
  let score = 0;
  if (intent.profession) {
    if (resolveTrainerProfessionCategory(trainer) === intent.profession) {
      score = Math.max(score, SCORE_PROFESSION);
    } else {
      const band = bandForPhrases(trainer, intent.professionPhrases);
      if (band) score = Math.max(score, scoreBand(band, SCORE_TITLE));
    }
  }
  if (intent.specialty) {
    const wanted = fold(intent.specialty);
    const tagged = (trainer.specialty ?? []).some((item) => {
      const value = fold(item);
      return value === wanted || value.includes(wanted);
    });
    if (tagged) score = Math.max(score, SCORE_SPECIALTY);
    else {
      const band = bandForPhrases(trainer, intent.specialtyPhrases);
      if (band) score = Math.max(score, scoreBand(band, SCORE_TITLE));
    }
  }
  if (intent.credential && credentialMatch(trainer, intent.credential)) {
    score = Math.max(score, SCORE_CREDENTIAL);
  }
  if (intent.ambiguousPt && matchesAmbiguousPt(trainer)) {
    score = Math.max(score, SCORE_AMBIGUOUS);
  }
  return score;
}

export function scoreMarketplaceTrainer(
  trainer: Trainer,
  intent: MarketplaceSearchIntent
): number {
  if (intent.matchNone) return 0;
  const hasText = Boolean(
    intent.profession ||
      intent.specialty ||
      intent.credential ||
      intent.ambiguousPt ||
      intent.requiredTerms.length ||
      intent.topics.length
  );
  const formatOnly =
    (intent.inHome || intent.smallGroup || intent.serviceType === "virtual") &&
    !hasText;
  if (!hasText && !formatOnly) return 0;
  if (formatOnly) return SCORE_FORMAT;

  if (intent.credential && !intent.profession && !intent.specialty && !intent.ambiguousPt) {
    if (!credentialMatch(trainer, intent.credential)) return 0;
  }
  if (
    intent.ambiguousPt &&
    !intent.profession &&
    !intent.specialty &&
    !intent.credential &&
    !matchesAmbiguousPt(trainer)
  ) {
    return 0;
  }

  let score = categoryScore(trainer, intent);
  const named = identityScore(trainer, intent);

  if (intent.requiredTerms.length) {
    const cover = coverTerms(trainer, intent.requiredTerms);
    if (!cover) return 0;
    if (named >= SCORE_PREFIX) score = Math.max(score, named);
    else if (cover === "fuzzy") score = score > 0 ? Math.min(score, SCORE_FUZZY) : SCORE_FUZZY;
    else if (cover === "bio") score = score > 0 ? Math.min(score, SCORE_BIO) : SCORE_BIO;
    else if (cover === "experience") {
      score = Math.max(score, SCORE_EXPERIENCE);
    } else {
      score = Math.max(score, named || SCORE_PARTIAL);
    }
  } else if (named >= SCORE_EXACT) {
    score = Math.max(score, named);
  }

  if (!score) return 0;

  if (intent.topics.length) {
    const band = bandForPhrases(trainer, intent.topics);
    if (band === "strong" || band === "experience") score += TOPIC_BONUS;
  }
  return score;
}

export function isDirectIdentityQuery(intent: MarketplaceSearchIntent): boolean {
  if (intent.matchNone || intent.requiredTerms.length === 0) return false;
  return (
    !intent.profession &&
    !intent.specialty &&
    !intent.credential &&
    !intent.ambiguousPt &&
    !intent.inHome &&
    !intent.smallGroup &&
    intent.serviceType !== "virtual"
  );
}

export function trainerMatchesIdentity(
  trainer: Trainer,
  intent: MarketplaceSearchIntent
): boolean {
  const tokens = identityTokens(trainer);
  return intent.requiredTerms.every((term) => tokens.has(term));
}

export function rankMarketplaceSearchHits(
  trainers: readonly Trainer[],
  query: string,
  origin: UserGeoPoint | null,
  categoryFilters: { profession?: string; specialty?: string } = {}
): Trainer[] {
  const intent = interpretMarketplaceQuery(query);
  const proximity = sortTrainersByProximity(trainers, origin, categoryFilters);
  if (!query.trim() || intent.matchNone) return proximity;
  const order = new Map(proximity.map((trainer, index) => [trainer.id, index]));
  return [...trainers].sort((a, b) => {
    const delta = scoreMarketplaceTrainer(b, intent) - scoreMarketplaceTrainer(a, intent);
    if (delta !== 0) return delta;
    return (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0);
  });
}

/** True when the query still names a person, profession, place, or preference. */
export function marketplaceQueryHasTextIntent(
  intent: MarketplaceSearchIntent
): boolean {
  return Boolean(
    intent.profession ||
      intent.specialty ||
      intent.credential ||
      intent.ambiguousPt ||
      intent.requiredTerms.length ||
      intent.topics.length ||
      intent.inHome ||
      intent.smallGroup ||
      intent.serviceType ||
      intent.city ||
      intent.neighborhood
  );
}

export function trainerPassesSearchPreferences(
  trainer: Trainer,
  intent: MarketplaceSearchIntent
): boolean {
  if (intent.inHome && !trainerOffersInHome(trainer)) return false;
  if (intent.smallGroup && !trainerOffersSmallGroup(trainer)) return false;
  if (intent.serviceType === "virtual" && !trainerOffersOnline(trainer)) return false;
  return true;
}
