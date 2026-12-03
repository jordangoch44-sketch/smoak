"use client";

/** Trainer image with gradient + initials fallback on load error / missing src */
import Image from "next/image";
import { useEffect, useState } from "react";
import { cn, getInitials } from "@/lib/utils";

/** Drop a photo that never finishes so it cannot hold the connection. */
const PHOTO_GIVE_UP_MS = 12_000;

const sizeClasses = {
  compact: "h-[104px] w-[88px] rounded-xl",
  square: "h-24 w-24 rounded-2xl sm:h-32 sm:w-32",
  card: "h-full w-full",
  hero: "h-full w-full",
} as const;

export type TrainerThumbnailSize = keyof typeof sizeClasses;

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
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const initials = getInitials(name);

  useEffect(() => {
    setFailed(false);
    setLoaded(false);
  }, [normalizedSrc]);

  useEffect(() => {
    if (!normalizedSrc || failed || loaded) return;
    const timer = window.setTimeout(() => setFailed(true), PHOTO_GIVE_UP_MS);
    return () => window.clearTimeout(timer);
  }, [normalizedSrc, failed, loaded]);

  return (
    <div
      className={cn(
        "relative shrink-0 overflow-hidden bg-graphite-800",
        sizeClasses[size],
        className
      )}
    >
      <InitialsFallback initials={initials} size={size} overlay />
      {normalizedSrc && !failed ? (
        <Image
          src={normalizedSrc}
          alt={alt ?? name}
          fill
          priority={priority}
          sizes={
            size === "compact"
              ? "88px"
              : size === "square"
                ? "128px"
                : size === "hero"
                  ? "100vw"
                  : "(max-width: 768px) 100vw, (max-width: 1200px) 50vw, 33vw"
          }
          className={cn(
            imageObjectClass[size],
            imageClassName,
            loaded ? "opacity-100" : "opacity-0"
          )}
          onLoad={() => setLoaded(true)}
          onError={() => setFailed(true)}
        />
      ) : null}
    </div>
  );
}
