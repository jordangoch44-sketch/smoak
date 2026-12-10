"use client";

import Image from "next/image";
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { TrainerThumbnail } from "@/components/ui/TrainerThumbnail";
import { useProfileHeroCoverGallery } from "@/hooks/useProfileHeroCoverGallery";
import { cn } from "@/lib/utils";
import {
  ProfileMediaShimmer,
  useProfileMediaReady,
} from "./ProfileMediaShimmer";

import {
  resolveSlideshowFrame,
  slideshowFrameIsView,
  slideshowFrameToImageStyle,
  type SlideshowFrameMap,
} from "@/lib/media/slideshow-frame";

export interface ProfileHeroCoverSlide {
  type: "image" | "video";
  src: string;
  poster?: string;
}

interface ProfileHeroCoverGalleryProps {
  slides: ProfileHeroCoverSlide[];
  trainerName: string;
  fallbackHeroImage: string;
  slideshowFrames?: SlideshowFrameMap;
  /** The slide on screen has a real frame. Used to clear the hero wash. */
  onActiveReadyChange?: (ready: boolean) => void;
}

function CoverSlideVideo({
  src,
  poster,
  loop,
  onPlaying,
  onEnded,
  onReadyChange,
}: {
  src: string;
  poster?: string;
  loop: boolean;
  onPlaying: () => void;
  onEnded: () => void;
  onReadyChange?: (ready: boolean) => void;
}) {
  const ref = useRef<HTMLVideoElement>(null);
  const { ready, markReady, bind } = useProfileMediaReady(src);

  useEffect(() => {
    onReadyChange?.(ready);
  }, [onReadyChange, ready]);

  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    video.muted = true;
    const play = video.play();
    if (play) play.catch(() => {});
    return () => {
      video.pause();
    };
  }, [src]);

  return (
    <>
      {ready ? null : <ProfileMediaShimmer />}
      <video
        ref={(node) => {
          ref.current = node;
          bind(node);
        }}
        className={cn(
          "profile-hero-cover__video profile-media-fade",
          !ready && "profile-media--pending"
        )}
        src={src}
        poster={poster || undefined}
        playsInline
        muted
        autoPlay
        loop={loop}
        preload="metadata"
        onLoadedData={markReady}
        onPlaying={() => {
          markReady();
          onPlaying();
        }}
        onEnded={onEnded}
        onError={markReady}
      />
    </>
  );
}

function CoverStill({
  src,
  framed,
  frameStyle,
  priority,
  onError,
  onReadyChange,
}: {
  src: string;
  framed: boolean;
  frameStyle: CSSProperties;
  priority: boolean;
  onError: () => void;
  onReadyChange?: (ready: boolean) => void;
}) {
  const slotRef = useRef<HTMLSpanElement>(null);
  const { ready, markReady, bind } = useProfileMediaReady(src);

  useEffect(() => {
    onReadyChange?.(ready);
  }, [onReadyChange, ready]);

  useEffect(() => {
    const img = slotRef.current?.querySelector("img");
    if (img instanceof HTMLImageElement && img.complete && img.naturalWidth > 0) {
      markReady();
    }
  }, [src, markReady]);

  return (
    <span ref={slotRef} className="profile-media-slot">
      {ready ? null : <ProfileMediaShimmer />}
      {framed ? (
        // A saved window sizes the photo itself. next/image `fill`
        // rejects that height, so this slide is a plain image.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          ref={bind}
          src={src}
          alt=""
          className={cn(
            "profile-hero-cover__still--framed profile-media-fade",
            !ready && "profile-media--pending"
          )}
          style={frameStyle}
          draggable={false}
          onLoad={markReady}
          onError={onError}
        />
      ) : (
        <Image
          src={src}
          alt=""
          fill
          sizes="100vw"
          className={cn("object-cover profile-media-fade", !ready && "profile-media--pending")}
          style={frameStyle}
          priority={priority}
          onLoad={markReady}
          onError={onError}
        />
      )}
    </span>
  );
}

/** Cover slideshow only — gallery lightbox is owned by ProfileHero. */
export function ProfileHeroCoverGallery({
  slides: slideInput,
  trainerName,
  fallbackHeroImage,
  slideshowFrames,
  onActiveReadyChange,
}: ProfileHeroCoverGalleryProps) {
  const slides = useMemo(() => {
    const list = slideInput.filter((slide) => slide.src.trim().length > 0);
    if (list.length > 0) return list;
    return fallbackHeroImage.trim()
      ? [{ type: "image" as const, src: fallbackHeroImage }]
      : [];
  }, [slideInput, fallbackHeroImage]);

  const [videoHolding, setVideoHolding] = useState(false);
  const [failedStills, setFailedStills] = useState<Record<string, true>>({});
  const { index, canSlide, goNext, onTouchStart, onTouchEnd } =
    useProfileHeroCoverGallery({
      imageCount: slides.length,
      holdAutoplay: videoHolding,
    });

  useEffect(() => {
    setVideoHolding(false);
  }, [index]);

  const activeSrc = slides[index]?.src ?? "";
  const [readyBySrc, setReadyBySrc] = useState<Record<string, boolean>>({});
  const markSlideReady = useCallback((src: string, ready: boolean) => {
    setReadyBySrc((current) =>
      current[src] === ready ? current : { ...current, [src]: ready }
    );
  }, []);

  useEffect(() => {
    if (!activeSrc) return;
    onActiveReadyChange?.(Boolean(readyBySrc[activeSrc]));
  }, [activeSrc, onActiveReadyChange, readyBySrc]);

  if (slides.length === 0) {
    return (
      <TrainerThumbnail
        src={fallbackHeroImage}
        name={trainerName}
        size="hero"
        priority
        shimmer
        onSettled={() => onActiveReadyChange?.(true)}
        className="profile-hero__media absolute inset-0 z-0"
      />
    );
  }

  return (
    <div
      className="profile-hero-cover absolute inset-0 z-0"
      onTouchStart={onTouchStart}
      onTouchEnd={onTouchEnd}
      aria-roledescription={canSlide ? "carousel" : undefined}
      aria-label={
        slides.some((slide) => slide.type === "video")
          ? `${trainerName} photos and videos`
          : `${trainerName} photos`
      }
    >
      <div className="profile-hero-cover__track">
        {slides.map((slide, slideIndex) => {
          const isActive = slideIndex === index;
          const isNeighbor =
            canSlide &&
            (slideIndex === (index + slides.length - 1) % slides.length ||
              slideIndex === (index + 1) % slides.length);
          if (!isActive && !isNeighbor) return null;

          const still =
            slide.type === "video" ? slide.poster?.trim() || "" : slide.src;
          const stillFrame = resolveSlideshowFrame(
            slideshowFrames ?? {},
            still
          );
          const stillIsView = slideshowFrameIsView(stillFrame);

          return (
            <div
              key={`${slide.src}-${slideIndex}`}
              className={cn(
                "profile-hero-cover__slide",
                isActive && "profile-hero-cover__slide--active"
              )}
              aria-hidden={!isActive}
            >
              {slide.type === "video" && isActive ? (
                <CoverSlideVideo
                  src={slide.src}
                  poster={still}
                  loop={!canSlide}
                  onPlaying={() => setVideoHolding(true)}
                  onEnded={() => {
                    setVideoHolding(false);
                    if (canSlide) goNext();
                  }}
                  onReadyChange={
                    isActive
                      ? (ready) => markSlideReady(slide.src, ready)
                      : undefined
                  }
                />
              ) : still && !failedStills[still] ? (
                <CoverStill
                  src={still}
                  framed={stillIsView}
                  frameStyle={slideshowFrameToImageStyle(stillFrame)}
                  priority={slideIndex === 0}
                  onReadyChange={
                    isActive
                      ? (ready) => markSlideReady(slide.src, ready)
                      : undefined
                  }
                  onError={() => {
                    setFailedStills((current) =>
                      current[still] ? current : { ...current, [still]: true }
                    );
                    if (isActive) markSlideReady(slide.src, true);
                  }}
                />
              ) : null}
            </div>
          );
        })}
      </div>
    </div>
  );
}
