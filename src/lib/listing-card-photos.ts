import type { Trainer } from "@/types";

const LISTING_CARD_PHOTO_LIMIT = 3;

function cardPhotoKey(url: string): string {
  const trimmed = url.trim();
  const query = trimmed.indexOf("?");
  return query >= 0 ? trimmed.slice(0, query) : trimmed;
}

function safeCardPhotoSrc(url: string | null | undefined): string | null {
  const value = url?.trim() ?? "";
  if (!value) return null;
  if (/^(javascript|data|vbscript):/i.test(value)) return null;
  if (/^(https?:\/\/|\/)/i.test(value)) return value;
  return null;
}

function pushCardPhoto(
  photos: string[],
  seen: Set<string>,
  raw: string | null | undefined
): void {
  if (photos.length >= LISTING_CARD_PHOTO_LIMIT) return;
  const src = safeCardPhotoSrc(raw);
  if (!src) return;
  const key = cardPhotoKey(src);
  if (seen.has(key)) return;
  seen.add(key);
  photos.push(src);
}

/**
 * Photos for a listing card (search map card and marketplace portrait cards).
 * The profile photo is first, then cover photos in gallery order. Three max.
 */
export function exploreMapCardPhotos(trainer: Trainer): string[] {
  const photos: string[] = [];
  const seen = new Set<string>();
  pushCardPhoto(photos, seen, trainer.image);
  if (photos.length === 0) pushCardPhoto(photos, seen, trainer.heroImage);

  const covers = [
    trainer.heroImage,
    ...(trainer.galleryImages ?? []),
    ...(trainer.gallery ?? [])
      .filter((item) => item.type === "image")
      .map((item) => item.src),
  ];
  for (const url of covers) {
    if (photos.length >= LISTING_CARD_PHOTO_LIMIT) break;
    pushCardPhoto(photos, seen, url);
  }
  return photos;
}
