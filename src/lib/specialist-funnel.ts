/**
 * Hidden specialist acquisition landing for Meta / Google ads.
 * Not linked from public chrome. CTA continues into specialist onboarding.
 */

import { JOIN_ROLE_PARAM } from "@/lib/join-flow";
import { exploreMapCardPhotos } from "@/lib/listing-card-photos";
import type { Trainer } from "@/types/trainer";

export const SPECIALIST_FUNNEL_PATH = "/for-specialists";

export const SPECIALIST_FUNNEL_JOIN_PATH = "/create-account";

/** Campaign tags copied onto the specialist signup URL. */
export const SPECIALIST_FUNNEL_CAMPAIGN_KEYS = [
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_content",
  "utm_term",
  "fbclid",
  "gclid",
] as const;

export type SpecialistFunnelSearchParams = Record<
  string,
  string | string[] | undefined
>;

export interface SpecialistFunnelProof {
  id: string;
  name: string;
  profession: string;
  location: string;
  image: string;
}

export const SPECIALIST_FUNNEL_COPY = {
  eyebrow: "For specialists",
  title: "Get discovered by more local clients.",
  lede: "Free to list. No commissions. Keep 100% of what you charge.",
  cta: "Create your free profile",
  ctaHint: "Takes a few minutes. Profiles go live after review.",
  proofTitle: "This is how clients find you",
  proofLede:
    "A public listing with photos, specialties, and a way to inquire — built for people searching nearby.",
  stepsTitle: "How it works",
  benefitsTitle: "What you get",
  moneyTitle: "You keep the session.",
  moneyBody:
    "Creating a profile, appearing in Explore, and receiving inquiries are free. Clients pay you directly. SMOAC does not take a booking fee or a cut of your sessions.",
  fitTitle: "A fit if you train or coach people",
  faqTitle: "Questions",
  closeTitle: "Ready to be found?",
  closeLede:
    "Apply now. When you go live, local clients can find your listing and message you.",
} as const;

export const SPECIALIST_FUNNEL_STEPS = [
  {
    n: "01",
    title: "Apply",
    body: "Share your practice, photos, location, and pricing in a short interview.",
  },
  {
    n: "02",
    title: "We review",
    body: "SMOAC reviews the application before the listing goes public.",
  },
  {
    n: "03",
    title: "Go live",
    body: "Clients nearby can find you, save you, and send an inquiry.",
  },
] as const;

export const SPECIALIST_FUNNEL_BENEFITS = [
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
    body: "You set session prices. SMOAC does not process those payments.",
  },
] as const;

export const SPECIALIST_FUNNEL_FIT = [
  "Personal trainers and strength coaches",
  "Nutrition, recovery, and wellness specialists",
  "Independent practices that want local discovery",
] as const;

export const SPECIALIST_FUNNEL_FAQS = [
  {
    q: "I already have Instagram.",
    a: "Instagram is your portfolio. SMOAC is local discovery plus a direct inquiry from people searching nearby.",
  },
  {
    q: "Will I get clients?",
    a: "You get a listing and inbound messages. You still close the session with the client.",
  },
  {
    q: "How long does this take?",
    a: "The application is a few minutes. Profiles go live after review.",
  },
  {
    q: "Do I need a website?",
    a: "No. Your SMOAC profile is the listing clients see.",
  },
] as const;

function firstParam(
  value: string | string[] | undefined
): string | null {
  const raw = Array.isArray(value) ? value[0] : value;
  const trimmed = raw?.trim() ?? "";
  return trimmed ? trimmed.slice(0, 200) : null;
}

/** Specialist signup URL, keeping ad campaign tags from the landing visit. */
export function buildSpecialistFunnelJoinHref(
  searchParams?: SpecialistFunnelSearchParams | URLSearchParams | string | null
): string {
  const params = new URLSearchParams();
  params.set(JOIN_ROLE_PARAM, "specialist");

  const read = (key: string): string | null => {
    if (!searchParams) return null;
    if (typeof searchParams === "string") {
      const raw = searchParams.startsWith("?")
        ? searchParams.slice(1)
        : searchParams;
      return firstParam(new URLSearchParams(raw).get(key) ?? undefined);
    }
    if (searchParams instanceof URLSearchParams) {
      return firstParam(searchParams.get(key) ?? undefined);
    }
    return firstParam(searchParams[key]);
  };

  for (const key of SPECIALIST_FUNNEL_CAMPAIGN_KEYS) {
    const value = read(key);
    if (value) params.set(key, value);
  }

  return `${SPECIALIST_FUNNEL_JOIN_PATH}?${params.toString()}`;
}

/** Live listings used as visual proof. Cards on the funnel do not link out. */
export function pickSpecialistFunnelProof(
  trainers: readonly Trainer[],
  limit = 3
): SpecialistFunnelProof[] {
  const ranked = trainers
    .map((trainer) => {
      const image = exploreMapCardPhotos(trainer)[0] ?? "";
      const score =
        (trainer.featured ? 4 : 0) +
        (trainer.verified ? 2 : 0) +
        (trainer.topRanked ? 1 : 0);
      return { trainer, image, score };
    })
    .filter((row) => row.image)
    .sort((a, b) => b.score - a.score || a.trainer.name.localeCompare(b.trainer.name));

  return ranked.slice(0, Math.max(0, limit)).map(({ trainer, image }) => ({
    id: trainer.id,
    name: trainer.name,
    profession: trainer.profession,
    location: trainer.location?.trim() || trainer.city,
    image,
  }));
}
