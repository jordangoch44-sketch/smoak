/**
 * Card and map photos go through the Next image optimizer so a phone on a
 * weak connection downloads a small JPEG instead of the original camera file.
 * Profile text stays on its own request and is not tied to these bytes.
 */

const LISTING_WIDTHS = [64, 96, 128, 256, 384, 640, 750, 828, 1080] as const;

export type ListingImageWidth = (typeof LISTING_WIDTHS)[number];

/** Matches `images.qualities` in next.config — other values are rejected. */
const LISTING_IMAGE_QUALITY = 75;

export function listingImageUrl(
  src: string | null | undefined,
  width: ListingImageWidth
): string | null {
  const value = src?.trim() ?? "";
  if (!value || /^(?:javascript|data|blob|vbscript):/i.test(value)) return null;
  if (value.startsWith("/_next/image")) return value;
  if (!/^(https?:\/\/|\/)/i.test(value)) return null;
  if (/\.svg(?:$|\?)/i.test(value)) return value;
  return `/_next/image?url=${encodeURIComponent(value)}&w=${width}&q=${LISTING_IMAGE_QUALITY}`;
}
