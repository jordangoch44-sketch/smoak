import type { Metadata } from "next";
import { formatIndexableProviderLocation } from "@/lib/seo/specialist-search-places";
import { resolveTrainerProfessionCategory } from "@/lib/profession-category";
import { SPECIALIST_SHARE_IMAGE } from "@/lib/seo/specialist-share-image";
import { absoluteUrl } from "@/lib/seo/site-url";
import {
  publicTrainerSlug,
  trainerProfilePath,
  type TrainerPublicIdentity,
} from "@/lib/trainer-profile-path";
import type { Trainer } from "@/types/trainer";

function truncate(text: string, max: number): string {
  const trimmed = text.trim();
  if (trimmed.length <= max) return trimmed;
  return `${trimmed.slice(0, max - 1).trimEnd()}…`;
}

export function specialistShareImageUrl(
  origin: string,
  trainer: TrainerPublicIdentity
): string {
  const base = origin.replace(/\/$/, "");
  const key = encodeURIComponent(publicTrainerSlug(trainer));
  return `${base}/api/og/specialist/${key}?v=2`;
}

export function buildTrainerPageMetadata(
  trainer: Trainer,
  shareImageUrl: string
): Metadata {
  const profession =
    resolveTrainerProfessionCategory(trainer) ||
    trainer.profession?.trim() ||
    "Wellness Specialist";
  const location =
    formatIndexableProviderLocation(trainer) ||
    trainer.city?.trim() ||
    trainer.location?.trim() ||
    "";
  const title = location
    ? `${trainer.name} · ${profession} · ${location}`
    : `${trainer.name} · ${profession}`;
  const bio = trainer.bio?.trim() ?? "";
  const headline = trainer.title?.trim() ?? "";
  const description = truncate(
    bio ||
      headline ||
      `${trainer.name} is a ${profession}${location ? ` in ${location}` : ""}. View session rates, reviews, and specialties on SMOAC.`,
    160
  );
  const canonical = absoluteUrl(trainerProfilePath(trainer));

  return {
    title,
    description,
    robots: { index: true, follow: true },
    alternates: { canonical },
    openGraph: {
      title: trainer.name,
      description,
      url: canonical,
      type: "website",
      siteName: "SMOAC",
      images: [
        {
          url: shareImageUrl,
          width: SPECIALIST_SHARE_IMAGE.width,
          height: SPECIALIST_SHARE_IMAGE.height,
          alt: `${trainer.name} on SMOAC`,
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title: trainer.name,
      description,
      images: [shareImageUrl],
    },
  };
}
