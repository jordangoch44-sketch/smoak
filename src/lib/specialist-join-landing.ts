/**
 * Public specialist recruiting landing at /join.
 * Ads destination — CTA continues into the existing specialist signup flow.
 */

import { exploreMapCardPhotos } from "@/lib/listing-card-photos";
import {
  formatTrainerSessionPrice,
  hasSessionPrice,
  resolveTrainerSessionPriceRange,
} from "@/lib/session-price";
import { trainerProfilePath } from "@/lib/trainer-profile-path";
import type { Trainer } from "@/types/trainer";

export const SPECIALIST_JOIN_LANDING_PATH = "/join";

export const SPECIALIST_JOIN_LANDING_COPY = {
  eyebrow: "For specialists",
  title: "Stop chasing clients. Let them find you.",
  subhead: "Get discovered by more local clients.",
  lede: "Free to list. No commissions. Keep 100% of what you charge.",
  offer: [
    { id: "free", label: "Free to list" },
    { id: "commission", label: "No commissions" },
    { id: "keep", label: "Keep 100% of what you charge" },
  ],
  cta: "Create your free profile",
  liveEyebrow: "REAL SPECIALISTS · SAN DIEGO",
  liveHeadlineLead: "Live on Smoac right ",
  liveHeadlineAccent: "now",
  liveSubline: "Real people, real prices — listed free.",
  liveFoot:
    "Your neighborhood could be next. Profiles are free while Smoac launches in San Diego.",
  viewProfile: "View profile",
  livePill: "LIVE",
  stepsTitle: "How it works",
  benefitsTitle: "What you get",
  moneyTitle: "You keep the session.",
  moneyBody:
    "Creating a profile, appearing in Explore, and receiving inquiries are free. Clients pay you directly. Smoac does not take a booking fee or a cut of your sessions.",
  fitTitle: "A fit if you train or coach people",
  faqTitle: "Questions",
  closeTitle: "Ready to be found?",
  closeLede:
    "Create your profile. When it goes live, clients nearby can find your listing and send an inquiry.",
} as const;

export const SPECIALIST_JOIN_LANDING_STEPS = [
  {
    n: "01",
    title: "Create your profile.",
    body: "Add your photos, location, specialties, and pricing. Takes a few minutes.",
  },
  {
    n: "02",
    title: "Quick review.",
    body: "Every profile is checked before it goes public, so clients only see real specialists.",
  },
  {
    n: "03",
    title: "Go live.",
    body: "Clients nearby can find you, save you, and send an inquiry.",
  },
] as const;

export const SPECIALIST_JOIN_LANDING_BENEFITS = [
  {
    title: "Show up nearby",
    body: "Appear in Explore and on the map for people looking in your area.",
  },
  {
    title: "Inquiries in one place",
    body: "Messages land in your dashboard, with an email ping when someone writes.",
  },
  {
    title: "A full public profile",
    body: "Photos, bio, specialties, pricing, and an intro video clients can play.",
  },
  {
    title: "Keep your rates",
    body: "You set session prices. Smoac does not process those payments.",
  },
] as const;

export const SPECIALIST_JOIN_LANDING_FIT = [
  "Personal trainers and strength coaches",
  "Nutrition, recovery, and wellness specialists",
  "Independent practices that want local discovery",
] as const;

export const SPECIALIST_JOIN_LANDING_FAQS = [
  {
    q: "I already have Instagram.",
    a: "Instagram is your portfolio. Smoac is a public listing people can find when they search nearby.",
  },
  {
    q: "What happens after I apply?",
    a: "Your profile is reviewed before it goes public. After that, clients can open the listing and send an inquiry.",
  },
  {
    q: "How long does this take?",
    a: "The application takes a few minutes. Profiles go live after review.",
  },
  {
    q: "Do I need a website?",
    a: "No. Your Smoac profile is the listing clients see.",
  },
] as const;

export interface SpecialistJoinLiveCard {
  id: string;
  href: string;
  name: string;
  specialty: string;
  neighborhood: string;
  priceLabel: string;
  image: string;
}

function primarySpecialty(trainer: Trainer): string {
  const featured = trainer.homepageSpecialties?.find((item) => item.trim());
  if (featured) return featured.trim();
  const first = trainer.specialty?.find((item) => item.trim());
  if (first) return first.trim();
  return trainer.profession?.trim() || "Specialist";
}

function hasCoverPhoto(trainer: Trainer): boolean {
  return exploreMapCardPhotos(trainer).length >= 2;
}

function hasCompletePricing(trainer: Trainer): boolean {
  const min = trainer.pricePerSessionMin;
  const max = trainer.pricePerSessionMax;
  if (typeof min === "number" && min > 0 && typeof max === "number" && max > 0) {
    return true;
  }
  return hasSessionPrice(resolveTrainerSessionPriceRange(trainer));
}

function liveScore(trainer: Trainer): number {
  return (hasCoverPhoto(trainer) ? 2 : 0) + (hasCompletePricing(trainer) ? 1 : 0);
}

/** Live Explore listings that have a photo and a listed session price. */
export function pickSpecialistJoinLiveCards(
  trainers: readonly Trainer[],
  limit = 3
): SpecialistJoinLiveCard[] {
  const ranked = trainers
    .map((trainer) => {
      const image = exploreMapCardPhotos(trainer)[0] ?? "";
      const priceRange = resolveTrainerSessionPriceRange(trainer);
      return { trainer, image, priceRange };
    })
    .filter(
      (row) => row.image && hasSessionPrice(row.priceRange)
    )
    .sort((a, b) => {
      const score = liveScore(b.trainer) - liveScore(a.trainer);
      if (score !== 0) return score;
      return a.trainer.name.localeCompare(b.trainer.name);
    });

  return ranked.slice(0, Math.max(0, limit)).map(({ trainer, image }) => ({
    id: trainer.id,
    href: trainerProfilePath(trainer),
    name: trainer.name,
    specialty: primarySpecialty(trainer),
    neighborhood: trainer.neighborhood?.trim() || trainer.city,
    priceLabel: formatTrainerSessionPrice(trainer),
    image,
  }));
}
