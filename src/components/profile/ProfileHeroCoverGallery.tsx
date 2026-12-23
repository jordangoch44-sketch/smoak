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
  trimStart?: number;
  trimEnd?: number;
}

interface ProfileHeroCoverGalleryProps {
  slides: ProfileHeroCoverSlide[];
  trainerName: string;
  fallbackHeroImage: string;
  slideshowFrames?: SlideshowFrameMap;
  /** The slide on screen has a real frame. Used to clear the hero wash. */
  onActiveReadyChange?: (ready: boolean) => void;
}

function armInlineVideo(node: HTMLVideoElement) {
  node.defaultMuted = true;
  node.muted = true;
  node.setAttribute("playsinline", "");
  node.setAttribute("webkit-playsinline", "");
}

function CoverSlideVideo({
  src,
  poster,
  trimStart = 0,
  trimEnd,
  loop,
  onEnded,
  onBlocked,
  onReadyChange,
}: {
  src: string;
  poster?: string;
  trimStart?: number;
  trimEnd?: number;
  loop: boolean;
  onEnded: () => void;
  /** Clip never started — let the slideshow move on. */
  onBlocked: () => void;
  onReadyChange?: (ready: boolean) => void;
}) {
  const ref = useRef<HTMLVideoElement>(null);
  const onBlockedRef = useRef(onBlocked);
  const blockedRef = useRef(false);
  onBlockedRef.current = onBlocked;
  const { ready, markReady, bind } = useProfileMediaReady(src);

  useEffect(() => {
    onReadyChange?.(ready);
  }, [onReadyChange, ready]);

  const trimStartRef = useRef(trimStart);
  const trimEndRef = useRef(trimEnd);
  const loopRef = useRef(loop);
  const onEndedRef = useRef(onEnded);
  trimStartRef.current = trimStart;
  trimEndRef.current = trimEnd;
  loopRef.current = loop;
  onEndedRef.current = onEnded;
  const hasTrim =
    trimStart > 0.04 ||
    (typeof trimEnd === "number" && Number.isFinite(trimEnd) && trimEnd > 0);

  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    let cancelled = false;
    blockedRef.current = false;
    const reportBlocked = () => {
      if (cancelled || blockedRef.current) return;
      blockedRef.current = true;
      onBlockedRef.current();
    };
    const startAt = () => Math.max(0, trimStartRef.current || 0);
    const start = () => {
      if (cancelled) return;
      armInlineVideo(video);
      if (video.currentTime < startAt() - 0.05) {
        try {
          video.currentTime = startAt();
        } catch {
          /* iOS can reject a seek before metadata. */
        }
      }
      const play = video.play();
      if (play) play.catch(() => {});
    };
    const onTimeUpdate = () => {
      const end = trimEndRef.current;
      if (typeof end !== "number" || !Number.isFinite(end) || end <= 0) return;
      if (video.currentTime < end - 0.04) return;
      if (loopRef.current) {
        try {
          video.currentTime = startAt();
        } catch {
          /* ignore */
        }
        const play = video.play();
        if (play) play.catch(() => {});
        return;
      }
      video.pause();
      onEndedRef.current();
    };
    const galleryOpen = () =>
      document.body.classList.contains("gallery-modal-open");
    start();
    video.addEventListener("canplay", start);
    video.addEventListener("timeupdate", onTimeUpdate);
    // The lightbox uses the only decoder on iPhone. Pause this clip while
    // that player is open, then resume when it closes.
    const syncGallery = () => {
      if (cancelled) return;
      if (galleryOpen()) {
        video.pause();
        return;
      }
      if (video.paused && !video.error) start();
    };
    const galleryObserver = new MutationObserver(syncGallery);
    galleryObserver.observe(document.body, {
      attributes: true,
      attributeFilter: ["class"],
    });
    syncGallery();
    // A phone clip can take a moment to buffer. If it has a frame and still
    // isn't moving, or it never starts, hand the slideshow back to photos.
    const stalled = window.setTimeout(() => {
      if (galleryOpen()) return;
      if (
        video.error ||
        (video.readyState >= 2 &&
          video.paused &&
          video.currentTime < startAt() + 0.05)
      ) {
        reportBlocked();
      }
    }, 2500);
    const hung = window.setTimeout(() => {
      if (galleryOpen()) return;
      if (video.paused || video.error) reportBlocked();
    }, 8000);
    return () => {
      cancelled = true;
      window.clearTimeout(stalled);
      window.clearTimeout(hung);
      galleryObserver.disconnect();
      video.removeEventListener("canplay", start);
      video.removeEventListener("timeupdate", onTimeUpdate);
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
          if (node) armInlineVideo(node);
        }}
        className="profile-hero-cover__video"
        src={src}
        poster={poster || undefined}
        playsInline
        muted
        autoPlay
        loop={loop && !hasTrim}
        preload="auto"
        onLoadedData={markReady}
        onPlaying={markReady}
        onEnded={onEnded}
        onError={() => {
          markReady();
          if (blockedRef.current) return;
          blockedRef.current = true;
          onBlocked();
        }}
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

  const [failedStills, setFailedStills] = useState<Record<string, true>>({});
  const indexRef = useRef(0);
  const { index, canSlide, goNext, onTouchStart, onTouchEnd } =
    useProfileHeroCoverGallery({
      imageCount: slides.length,
      // Stay on a clip until it finishes. The photo timer was cutting videos
      // off before the phone had a frame to play.
      holdAutoplay: () => slides[indexRef.current]?.type === "video",
    });
  indexRef.current = index;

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
                  trimStart={slide.trimStart}
                  trimEnd={slide.trimEnd}
                  loop={!canSlide}
                  onEnded={() => {
                    if (canSlide) goNext();
                  }}
                  onBlocked={() => {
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
