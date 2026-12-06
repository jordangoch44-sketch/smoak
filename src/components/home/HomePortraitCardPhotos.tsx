"use client";

import { useEffect, useRef, useState } from "react";
import { TrainerThumbnail } from "@/components/ui/TrainerThumbnail";
import { exploreMapCardPhotos } from "@/lib/listing-card-photos";
import { listingImageUrl } from "@/lib/media/listing-image";
import { cn } from "@/lib/utils";
import type { Trainer } from "@/types";

/** Same sideways nudge the search card treats as a photo swipe, not a tap. */
const PHOTO_SWIPE_PX = 8;

interface HomePortraitCardPhotosProps {
  trainer: Trainer;
  priority?: boolean;
  /** Promo ribbon sits on the bottom of the photo. Lift the dots above it. */
  dotsAboveRibbon?: boolean;
}

/**
 * Marketplace portrait photo.
 * One picture stays a single thumbnail. Two or three scroll sideways with
 * dots, matching the search card (profile photo, then cover photos).
 */
export function HomePortraitCardPhotos({
  trainer,
  priority = false,
  dotsAboveRibbon = false,
}: HomePortraitCardPhotosProps) {
  const photos = exploreMapCardPhotos(trainer);

  if (photos.length < 2) {
    return (
      <>
        <TrainerThumbnail
          src={photos[0] ?? trainer.image}
          name={trainer.name}
          size="card"
          priority={priority}
          className="home-portrait-card__thumb"
          imageClassName="home-portrait-card__thumb-img"
        />
        <div className="home-portrait-card__scrim" aria-hidden />
      </>
    );
  }

  return (
    <PhotoStrip
      trainerId={trainer.id}
      name={trainer.name}
      photos={photos}
      priority={priority}
      dotsAboveRibbon={dotsAboveRibbon}
    />
  );
}

function PhotoStrip({
  trainerId,
  name,
  photos,
  priority,
  dotsAboveRibbon,
}: {
  trainerId: string;
  name: string;
  photos: string[];
  priority: boolean;
  dotsAboveRibbon: boolean;
}) {
  const [photoIndex, setPhotoIndex] = useState(0);
  const [failed, setFailed] = useState<Record<number, true>>({});
  const pressRef = useRef<{ x: number; y: number; moved: boolean } | null>(null);
  const stripRef = useRef<HTMLDivElement | null>(null);
  const photoKey = photos.join("\0");
  const visible = photos
    .map((src, index) => ({ src, index }))
    .filter((photo) => !failed[photo.index]);
  const scrollable = visible.length > 1;

  useEffect(() => {
    setFailed({});
    setPhotoIndex(0);
  }, [photoKey]);

  useEffect(() => {
    const el = stripRef.current;
    if (!el || !scrollable) return;

    let startX = 0;
    let startY = 0;
    let startLeft = 0;
    let axis: "x" | "y" | null = null;

    const onStart = (event: TouchEvent) => {
      const touch = event.touches[0];
      if (!touch) return;
      startX = touch.clientX;
      startY = touch.clientY;
      startLeft = el.scrollLeft;
      axis = null;
    };

    const onMove = (event: TouchEvent) => {
      const touch = event.touches[0];
      if (!touch) return;
      const dx = touch.clientX - startX;
      const dy = touch.clientY - startY;
      if (!axis) {
        if (Math.hypot(dx, dy) < PHOTO_SWIPE_PX) return;
        axis = Math.abs(dx) > Math.abs(dy) ? "x" : "y";
        if (axis === "x") el.style.scrollSnapType = "none";
      }
      if (axis !== "x") return;
      if (event.cancelable) event.preventDefault();
      el.scrollLeft = startLeft - dx;
    };

    const onEnd = () => {
      if (axis === "x") {
        const width = el.clientWidth || 1;
        const maxIndex = Math.max(0, el.children.length - 1);
        const next = Math.max(0, Math.min(maxIndex, Math.round(el.scrollLeft / width)));
        el.style.scrollSnapType = "";
        el.scrollTo({ left: next * width, behavior: "smooth" });
      }
      axis = null;
    };

    el.addEventListener("touchstart", onStart, { passive: true });
    el.addEventListener("touchmove", onMove, { passive: false });
    el.addEventListener("touchend", onEnd);
    el.addEventListener("touchcancel", onEnd);
    return () => {
      el.removeEventListener("touchstart", onStart);
      el.removeEventListener("touchmove", onMove);
      el.removeEventListener("touchend", onEnd);
      el.removeEventListener("touchcancel", onEnd);
    };
  }, [scrollable, photoKey]);

  if (visible.length === 0) {
    return (
      <>
        <TrainerThumbnail
          src={null}
          name={name}
          size="card"
          className="home-portrait-card__thumb"
          imageClassName="home-portrait-card__thumb-img"
        />
        <div className="home-portrait-card__scrim" aria-hidden />
      </>
    );
  }

  return (
    <>
      <div
        ref={stripRef}
        className={cn(
          "home-portrait-card__photo-strip",
          scrollable && "home-portrait-card__photo-strip--scroll"
        )}
        onPointerDown={(event) => {
          pressRef.current = {
            x: event.clientX,
            y: event.clientY,
            moved: false,
          };
        }}
        onPointerMove={(event) => {
          const press = pressRef.current;
          if (!press || press.moved) return;
          if (Math.hypot(event.clientX - press.x, event.clientY - press.y) > PHOTO_SWIPE_PX) {
            press.moved = true;
          }
        }}
        onPointerUp={(event) => {
          if (!pressRef.current?.moved) return;
          event.stopPropagation();
        }}
        onClickCapture={(event) => {
          if (!pressRef.current?.moved) return;
          pressRef.current = null;
          event.preventDefault();
          event.stopPropagation();
        }}
        onScroll={
          scrollable
            ? (event) => {
                const width = event.currentTarget.clientWidth;
                if (width <= 0) return;
                const next = Math.round(event.currentTarget.scrollLeft / width);
                setPhotoIndex((current) => (current === next ? current : next));
              }
            : undefined
        }
      >
        {visible.map(({ src, index }, visibleIndex) => {
          const sized = listingImageUrl(src, 640) ?? src;
          return (
            <img
              key={`${trainerId}-${index}`}
              src={sized}
              alt={visibleIndex === 0 ? name : ""}
              width={240}
              height={300}
              className="home-portrait-card__photo"
              decoding="async"
              loading={priority && visibleIndex === 0 ? "eager" : "lazy"}
              fetchPriority={priority && visibleIndex === 0 ? "high" : "low"}
              draggable={false}
              onError={() =>
                setFailed((current) =>
                  current[index] ? current : { ...current, [index]: true }
                )
              }
            />
          );
        })}
      </div>
      <div className="home-portrait-card__scrim" aria-hidden />
      {scrollable ? (
        <div
          className={cn(
            "home-portrait-card__photo-dots",
            dotsAboveRibbon && "home-portrait-card__photo-dots--above-ribbon"
          )}
          aria-hidden="true"
        >
          {visible.map((photo, index) => (
            <span
              key={`${photo.src}-${photo.index}`}
              className={cn(
                "home-portrait-card__photo-dot",
                index === photoIndex && "home-portrait-card__photo-dot--active"
              )}
            />
          ))}
        </div>
      ) : null}
    </>
  );
}
