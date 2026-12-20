import type { SpecialistProfileOverrides } from "@/types/specialist-profile-edit";
import type {
  ClientTransformationPhoto,
  Trainer,
  TrainerMediaItem,
} from "@/types/trainer";

/**
 * Inline `data:` photos live inside the profile JSON. On a weak connection
 * that payload is the photo, so the specialist never finishes loading.
 * Keep remote URLs. Drop the embedded bytes.
 */

function remoteUrl(value: string | null | undefined): string {
  const trimmed = value?.trim() ?? "";
  if (!trimmed || /^data:/i.test(trimmed)) return "";
  return trimmed;
}

function stripMediaList(value: string): string {
  return value
    .split(/\r?\n/)
    .map((line) => remoteUrl(line))
    .filter(Boolean)
    .join("\n");
}

const MEDIA_LIST_KEYS = [
  "photoNotes",
  "videoNotes",
  "transformationNotes",
  "headerMediaOrder",
] as const;

const MEDIA_URL_KEYS = [
  "profilePhotoUrl",
  "coverImageUrl",
  "introVideoUrl",
] as const;

const MEDIA_JSON_KEYS = [
  "videoPostersJson",
  "introVideoPosterJson",
  "slideshowFramesJson",
] as const;

export function stripInlineMediaFromOverrides(
  overrides: SpecialistProfileOverrides
): SpecialistProfileOverrides {
  const next: SpecialistProfileOverrides = { ...overrides };

  for (const key of MEDIA_LIST_KEYS) {
    const value = next[key];
    if (typeof value !== "string") continue;
    const cleaned = stripMediaList(value);
    if (!cleaned) delete next[key];
    else next[key] = cleaned;
  }

  for (const key of MEDIA_URL_KEYS) {
    const value = next[key];
    if (typeof value !== "string") continue;
    if (!remoteUrl(value)) delete next[key];
  }

  if (Array.isArray(next.pinnedPhotos)) {
    const pins = next.pinnedPhotos.map((url) => remoteUrl(url)).filter(Boolean);
    if (pins.length === 0) delete next.pinnedPhotos;
    else next.pinnedPhotos = pins;
  }

  for (const key of MEDIA_JSON_KEYS) {
    const value = next[key];
    if (typeof value !== "string" || !value.includes("data:")) continue;
    next[key] = value.replace(
      /data:(?:image|video)\/[\w.+-]+;base64,[A-Za-z0-9+/=]+/g,
      ""
    );
  }

  return next;
}

export function stripTrainerInlineMedia(trainer: Trainer): Trainer {
  const galleryImages = (trainer.galleryImages ?? [])
    .map((url) => remoteUrl(url))
    .filter(Boolean);
  const gallery = (trainer.gallery ?? [])
    .map((item): TrainerMediaItem | null => {
      const src = remoteUrl(item.src);
      if (!src) return null;
      const poster = remoteUrl(item.poster);
      return { ...item, src, poster: poster || undefined };
    })
    .filter((item): item is TrainerMediaItem => item != null);
  const clientTransformations = (trainer.clientTransformations ?? [])
    .map((item): ClientTransformationPhoto | null => {
      const src = remoteUrl(item.src);
      if (!src) return null;
      return { ...item, src };
    })
    .filter((item): item is ClientTransformationPhoto => item != null);
  const image = remoteUrl(trainer.image);
  const heroImage = remoteUrl(trainer.heroImage) || image;
  const introSrc = remoteUrl(trainer.introVideo?.src);
  const introPoster = remoteUrl(trainer.introVideo?.poster);

  return {
    ...trainer,
    image: image || heroImage,
    heroImage,
    galleryImages,
    gallery,
    pinnedPhotos: (trainer.pinnedPhotos ?? [])
      .map((url) => remoteUrl(url))
      .filter(Boolean),
    clientTransformations,
    introVideo:
      trainer.introVideo && introSrc
        ? {
            ...trainer.introVideo,
            src: introSrc,
            poster: introPoster || undefined,
          }
        : undefined,
  };
}
