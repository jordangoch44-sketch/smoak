"use client";

/** Trainer image with gradient + initials behind the photo, and initials alone if it fails. */
import { useEffect, useState } from "react";
import {
  listingImageUrl,
  type ListingImageWidth,
} from "@/lib/media/listing-image";
import { cn, getInitials } from "@/lib/utils";

const sizeClasses = {
  compact: "h-[104px] w-[88px] rounded-xl",
  square: "h-24 w-24 rounded-2xl sm:h-32 sm:w-32",
  card: "h-full w-full",
  hero: "h-full w-full",
} as const;

export type TrainerThumbnailSize = keyof typeof sizeClasses;

/**
 * One optimizer width. A srcset makes Safari start the largest file (the img
 * `src`) before `srcset` arrives, so a phone search never finishes the photo.
 */
const LISTING_WIDTH: Record<TrainerThumbnailSize, ListingImageWidth> = {
  compact: 384,
  square: 384,
  card: 640,
  hero: 1080,
};

/** Portrait crop — faces sit higher in the frame than landscape stock. */
const imageObjectClass: Record<TrainerThumbnailSize, string> = {
  compact: "object-cover object-[50%_18%]",
  square: "object-cover object-[50%_20%]",
  card: "object-cover object-[50%_18%]",
  hero: "object-cover object-[50%_18%]",
};

interface TrainerThumbnailProps {
  src?: string | null;
  name: string;
  alt?: string;
  size?: TrainerThumbnailSize;
  priority?: boolean;
  className?: string;
  imageClassName?: string;
}

function normalizeImageSrc(src: string | null | undefined): string | null {
  if (typeof src !== "string") return null;
  const trimmed = src.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function InitialsFallback({
  initials,
  size,
  className,
  overlay = false,
}: {
  initials: string;
  size: TrainerThumbnailSize;
  className?: string;
  overlay?: boolean;
}) {
  return (
    <div
      className={cn(
        "overflow-hidden bg-gradient-to-br from-graphite-600 via-graphite-800 to-black",
        overlay ? "absolute inset-0" : "relative shrink-0",
        !overlay && sizeClasses[size],
        className
      )}
      aria-hidden
    >
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_30%_20%,rgba(255,255,255,0.12),transparent_55%)]" />
      <span className="absolute inset-0 flex items-center justify-center text-lg font-medium tracking-wide text-white/85 sm:text-xl">
        {initials}
      </span>
    </div>
  );
}

export function TrainerThumbnail({
  src,
  name,
  alt,
  size = "compact",
  priority = false,
  className,
  imageClassName,
}: TrainerThumbnailProps) {
  const normalizedSrc = normalizeImageSrc(src);
  const sizedSrc = normalizedSrc
    ? listingImageUrl(normalizedSrc, LISTING_WIDTH[size])
    : null;
  const [failed, setFailed] = useState(false);
  const initials = getInitials(name);

  useEffect(() => {
    setFailed(false);
  }, [sizedSrc]);

  return (
    <div
      className={cn(
        "relative shrink-0 overflow-hidden bg-graphite-800",
        sizeClasses[size],
        className
      )}
    >
      <InitialsFallback initials={initials} size={size} overlay />
      {sizedSrc && !failed ? (
        <img
          src={sizedSrc}
          alt={alt ?? name}
          className={cn(
            "absolute inset-0 h-full w-full",
            imageObjectClass[size],
            imageClassName
          )}
          decoding="async"
          loading={priority ? "eager" : "lazy"}
          fetchPriority={priority ? "high" : "low"}
          draggable={false}
          onError={() => setFailed(true)}
        />
      ) : null}
    </div>
  );
}
