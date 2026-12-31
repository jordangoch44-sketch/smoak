"use client";

import Image from "next/image";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type SyntheticEvent,
} from "react";
import { createPortal } from "react-dom";
import { FastActivateButton } from "@/components/ui/FastActivateButton";
import { PlayIcon, SpeakerIcon, SpeakerOffIcon } from "@/components/ui/icons";
import { MEDIA_TAP_SLOP_PX, TAP_SLOP_PX } from "@/hooks/useFastActivate";
import { useCarousel } from "@/hooks/useCarousel";
import { useHorizontalSwipe } from "@/hooks/useHorizontalSwipe";
import type { ProfileGalleryMedia } from "@/types/profile-gallery";
import {
  clampVideoTrim,
  formatClipSecondsLabel,
  formatPlayerClock,
} from "@/lib/media/video-file";
import { cn } from "@/lib/utils";
import {
  ProfileMediaShimmer,
  useProfileMediaReady,
} from "./ProfileMediaShimmer";

function GalleryThumbStill({ src }: { src: string }) {
  const slotRef = useRef<HTMLSpanElement>(null);
  const { ready, markReady } = useProfileMediaReady(src);

  useEffect(() => {
    const img = slotRef.current?.querySelector("img");
    if (img instanceof HTMLImageElement && img.complete && img.naturalWidth > 0) {
      markReady();
    }
  }, [src, markReady]);

  return (
    <span ref={slotRef} className="profile-media-slot">
      {ready ? null : <ProfileMediaShimmer />}
      <Image
        src={src}
        alt=""
        fill
        sizes="80px"
        className={cn("object-cover profile-media-fade", !ready && "profile-media--pending")}
        loading="lazy"
        draggable={false}
        onLoad={markReady}
        onError={markReady}
      />
    </span>
  );
}

const CLOSE_MS = 300;
const OPEN_DISMISS_GRACE_MS = 450;
const PROTECTED_SELECTOR = "[data-gallery-protected]";
const CLOSE_SELECTOR = "[data-gallery-close]";

function readMediaAspect(
  node: HTMLImageElement | HTMLVideoElement | null
): number | null {
  if (!node) return null;
  const width =
    node instanceof HTMLVideoElement ? node.videoWidth : node.naturalWidth;
  const height =
    node instanceof HTMLVideoElement ? node.videoHeight : node.naturalHeight;
  if (width > 0 && height > 0) return width / height;
  return null;
}

interface ProfileGalleryModalProps {
  open: boolean;
  media: ProfileGalleryMedia[];
  initialIndex?: number;
  trainerName: string;
  onClose: () => void;
}

export function ProfileGalleryModal({
  open,
  media,
  initialIndex = 0,
  trainerName,
  onClose,
}: ProfileGalleryModalProps) {
  const { index, goTo, count } = useCarousel(media.length);
  const [videoPlaying, setVideoPlaying] = useState(false);
  const [videoMuted, setVideoMuted] = useState(true);
  const videoMutedRef = useRef(true);
  videoMutedRef.current = videoMuted;
  const [videoTime, setVideoTime] = useState(0);
  const [videoDuration, setVideoDuration] = useState(0);
  const [mounted, setMounted] = useState(false);
  const [visible, setVisible] = useState(false);
  const [isClosing, setIsClosing] = useState(false);
  const [mediaReady, setMediaReady] = useState(false);
  const [mediaAspect, setMediaAspect] = useState<number | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const trimRef = useRef({ start: 0, end: 0, duration: 0 });
  const thumbsRef = useRef<HTMLDivElement>(null);
  const modalRef = useRef<HTMLDivElement>(null);
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const closeFinishedRef = useRef(false);
  const openedAtRef = useRef(0);
  const dismissPressRef = useRef<{
    x: number;
    y: number;
    fromProtected: boolean;
  } | null>(null);

  const pauseVideo = useCallback((reset = true) => {
    setVideoPlaying(false);
    const video = videoRef.current;
    if (!video) return;
    try {
      video.pause();
      if (reset) {
        video.currentTime = trimRef.current.start;
        setVideoTime(0);
      }
    } catch {
      // Playback may already be stopped or unsupported
    }
  }, []);

  const goToSlide = useCallback(
    (next: number) => {
      pauseVideo();
      goTo(next);
    },
    [goTo, pauseVideo]
  );

  const { onTouchStart, onTouchEnd } = useHorizontalSwipe({
    enabled: mounted && visible && !isClosing && count > 1,
    onSwipeLeft: () => goToSlide(index + 1),
    onSwipeRight: () => goToSlide(index - 1),
  });

  const finishClose = useCallback(() => {
    if (closeFinishedRef.current) return;
    closeFinishedRef.current = true;
    if (closeTimerRef.current) {
      clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    setIsClosing(false);
    setVisible(false);
    setMediaReady(false);
    setMounted(false);
    onClose();
  }, [onClose]);

  const requestClose = useCallback(() => {
    if (isClosing || !mounted) return;
    pauseVideo();
    setVisible(false);
    setIsClosing(true);
    if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
    closeTimerRef.current = setTimeout(finishClose, CLOSE_MS);
  }, [finishClose, isClosing, mounted, pauseVideo]);

  const handleDismissPointerDown = useCallback(
    (event: React.PointerEvent<HTMLDivElement>) => {
      if (event.button !== 0) return;
      const target = event.target as HTMLElement;
      dismissPressRef.current = {
        x: event.clientX,
        y: event.clientY,
        fromProtected: Boolean(
          target.closest(PROTECTED_SELECTOR) || target.closest(CLOSE_SELECTOR)
        ),
      };
    },
    []
  );

  const handleDismissPointerUp = useCallback(
    (event: React.PointerEvent<HTMLDivElement>) => {
      if (isClosing || !visible) return;
      /* Ignore the same gesture that opened the gallery (esp. iOS). */
      if (Date.now() - openedAtRef.current < OPEN_DISMISS_GRACE_MS) return;
      const target = event.target as HTMLElement;
      if (target.closest(CLOSE_SELECTOR)) return;
      if (target.closest(PROTECTED_SELECTOR)) return;
      const press = dismissPressRef.current;
      dismissPressRef.current = null;
      if (!press || press.fromProtected) return;
      if (
        Math.hypot(event.clientX - press.x, event.clientY - press.y) >
        TAP_SLOP_PX
      ) {
        return;
      }
      requestClose();
    },
    [isClosing, requestClose, visible]
  );

  const handleCloseClick = useCallback(
    (event: React.PointerEvent<HTMLButtonElement>) => {
      event.preventDefault();
      event.stopPropagation();
      requestClose();
    },
    [requestClose]
  );

  const handleModalTransitionEnd = useCallback(
    (event: React.TransitionEvent<HTMLDivElement>) => {
      if (event.target !== modalRef.current) return;
      if (event.propertyName !== "opacity") return;
      if (!isClosing) return;
      finishClose();
    },
    [finishClose, isClosing]
  );

  useEffect(() => {
    if (!open) {
      queueMicrotask(() => {
        if (closeTimerRef.current) {
          clearTimeout(closeTimerRef.current);
          closeTimerRef.current = null;
        }
        setIsClosing(false);
        setVisible(false);
        setMediaReady(false);
        setMediaAspect(null);
        setMounted(false);
        document.body.classList.remove("gallery-modal-open");
      });
      return;
    }
    queueMicrotask(() => {
      closeFinishedRef.current = false;
      openedAtRef.current = Date.now();
      setMounted(true);
      setIsClosing(false);
      setMediaReady(false);
      setMediaAspect(null);
      videoMutedRef.current = true;
      setVideoMuted(true);
      setVideoTime(0);
      setVideoDuration(0);
      goTo(initialIndex);
    });
  }, [open, initialIndex, goTo]);

  useEffect(() => {
    queueMicrotask(() => {
      setMediaReady(false);
      setVideoTime(0);
      setVideoDuration(0);
      trimRef.current = { start: 0, end: 0, duration: 0 };
    });
  }, [index]);

  useEffect(() => {
    if (!mounted || isClosing) return;

    openedAtRef.current = Date.now();
    const frame = requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        openedAtRef.current = Date.now();
        setVisible(true);
      });
    });

    return () => cancelAnimationFrame(frame);
  }, [mounted, isClosing]);

  useEffect(() => {
    if (!mounted) return;

    const sheetOpen = document.body.classList.contains("profile-sheet-open");
    let previousOverflow = "";
    /* Sheet already locks scroll via body class — only set inline overflow
     * when the gallery is the sole layer so we don't unlock early on close. */
    if (!sheetOpen) {
      previousOverflow = document.body.style.overflow;
      document.body.style.overflow = "hidden";
    }
    document.body.classList.add("gallery-modal-open");

    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        requestClose();
      }
      if (event.key === "ArrowLeft") goToSlide(index - 1);
      if (event.key === "ArrowRight") goToSlide(index + 1);
    }

    window.addEventListener("keydown", onKeyDown, true);
    return () => {
      if (!sheetOpen) {
        document.body.style.overflow = previousOverflow;
      }
      document.body.classList.remove("gallery-modal-open");
      window.removeEventListener("keydown", onKeyDown, true);
    };
  }, [mounted, requestClose, goToSlide, index]);

  useEffect(() => {
    return () => {
      if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
      document.body.classList.remove("gallery-modal-open");
    };
  }, []);

  useEffect(() => {
    if (!visible || mediaReady) return;
    const frame = document.querySelector(".profile-gallery-modal__frame--active");
    const img = frame?.querySelector("img");
    const video = frame?.querySelector("video");
    if (img instanceof HTMLImageElement && img.complete && img.naturalWidth > 0) {
      const aspect = readMediaAspect(img);
      if (aspect) setMediaAspect(aspect);
      setMediaReady(true);
      return;
    }
    if (!(video instanceof HTMLVideoElement)) return;
    const aspect = readMediaAspect(video);
    if (aspect) setMediaAspect(aspect);
    if (video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
      setMediaReady(true);
    }
  }, [visible, mediaReady, index]);

  useEffect(() => {
    if (!mounted || !thumbsRef.current) return;
    const active = thumbsRef.current.querySelector<HTMLElement>(
      `[data-thumb-index="${index}"]`
    );
    active?.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" });
  }, [index, mounted]);

  const handlePlayVideo = useCallback(async () => {
    const current = media[index];
    if (!current || current.type !== "video") return;

    const video = videoRef.current;
    if (!video) return;

    try {
      video.muted = videoMuted;
      const trim = trimRef.current;
      if (
        video.currentTime < trim.start - 0.04 ||
        (trim.end > 0 && video.currentTime >= trim.end - 0.04)
      ) {
        video.currentTime = trim.start;
        setVideoTime(0);
      }
      await video.play();
      setVideoPlaying(true);
    } catch (error) {
      console.warn("Gallery video playback failed:", error);
      setVideoPlaying(false);
    }
  }, [index, media, videoMuted]);

  const handleTogglePlayback = useCallback(() => {
    /* The tap that opens the gallery can land on this control and pause it. */
    if (Date.now() - openedAtRef.current < OPEN_DISMISS_GRACE_MS) return;
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) {
      void handlePlayVideo();
      return;
    }
    pauseVideo(false);
  }, [handlePlayVideo, pauseVideo]);

  const activeVideoUrl =
    media[index]?.type === "video" ? media[index].url : "";

  useEffect(() => {
    if (!visible || isClosing || !activeVideoUrl) return;
    const video = videoRef.current;
    if (!video) return;
    video.defaultMuted = videoMutedRef.current;
    video.muted = videoMutedRef.current;
    const start = () => {
      if (videoRef.current !== video) return;
      video.muted = videoMutedRef.current;
      const play = video.play();
      if (!play) return;
      play
        .then(() => {
          video.removeEventListener("canplay", start);
          if (videoRef.current === video) setVideoPlaying(true);
        })
        .catch(() => {});
    };
    start();
    video.addEventListener("canplay", start);
    return () => video.removeEventListener("canplay", start);
  }, [activeVideoUrl, isClosing, visible]);

  const handleSeek = useCallback((nextTime: number) => {
    const video = videoRef.current;
    if (!video) return;
    const trim = trimRef.current;
    const duration = trim.duration || (Number.isFinite(video.duration) ? video.duration : 0);
    const clamped = Math.min(Math.max(0, nextTime), Math.max(0, duration));
    video.currentTime = trim.start + clamped;
    setVideoTime(clamped);
  }, []);

  const handleToggleMute = useCallback(() => {
    const video = videoRef.current;
    const next = !videoMuted;
    videoMutedRef.current = next;
    setVideoMuted(next);
    if (video) {
      video.defaultMuted = next;
      video.muted = next;
    }
  }, [videoMuted]);

  const handleMediaReady = useCallback(() => {
    setMediaReady(true);
  }, []);

  const handleImageReady = useCallback(
    (event: SyntheticEvent<HTMLImageElement>) => {
      const aspect = readMediaAspect(event.currentTarget);
      if (aspect) setMediaAspect(aspect);
      setMediaReady(true);
    },
    []
  );

  const handleImageError = useCallback(() => {
    setMediaAspect((current) => current ?? 1);
    setMediaReady(true);
  }, []);

  if (!mounted || typeof document === "undefined") return null;

  const empty = count === 0;

  return createPortal(
    <div
      ref={modalRef}
      className={cn(
        "profile-gallery-modal",
        visible && !isClosing && "profile-gallery-modal--visible",
        isClosing && "profile-gallery-modal--exit",
        (mediaReady || empty) && "profile-gallery-modal--media-ready",
        mediaAspect != null && "profile-gallery-modal--sized"
      )}
      role="dialog"
      aria-modal="true"
      aria-label={`${trainerName} gallery`}
      onPointerDown={handleDismissPointerDown}
      onPointerUp={handleDismissPointerUp}
      onTransitionEnd={handleModalTransitionEnd}
    >
      <div className="profile-gallery-modal__backdrop" aria-hidden />

      <button
        type="button"
        className="profile-gallery-modal__close"
        data-gallery-close
        aria-label="Close gallery"
        onClick={handleCloseClick}
        onPointerUp={handleCloseClick}
      >
        <span className="profile-gallery-modal__close-glyph" aria-hidden>
          ×
        </span>
      </button>

      <div className="profile-gallery-modal__content">
        {empty ? (
          <div
            className="profile-gallery-modal__empty"
            data-gallery-protected
            role="status"
          >
            <p className="profile-gallery-modal__empty-title">
              No gallery photos available
            </p>
            <p className="profile-gallery-modal__empty-copy">
              This specialist has not added gallery media yet.
            </p>
          </div>
        ) : (
          <>
            <div
              className="profile-gallery-modal__main"
              onTouchStart={onTouchStart}
              onTouchEnd={onTouchEnd}
            >
              <div
                className="profile-gallery-modal__stage"
                data-gallery-protected
                style={
                  mediaAspect
                    ? ({
                        "--gallery-aspect": String(mediaAspect),
                      } as CSSProperties)
                    : undefined
                }
              >
                {mediaReady ? null : <ProfileMediaShimmer />}
                {media.map((item, slideIndex) => (
                  <div
                    key={item.id}
                    className={cn(
                      "profile-gallery-modal__frame",
                      slideIndex === index &&
                        "profile-gallery-modal__frame--active"
                    )}
                    aria-hidden={slideIndex !== index}
                  >
                    {item.type === "image" ? (
                      <Image
                        src={item.url}
                        alt={item.alt ?? `${trainerName} gallery`}
                        fill
                        sizes="100vw"
                        className="profile-gallery-modal__media object-contain"
                        priority={slideIndex === index}
                        loading={slideIndex === index ? "eager" : "lazy"}
                        draggable={false}
                        onLoad={
                          slideIndex === index ? handleImageReady : undefined
                        }
                        onError={
                          slideIndex === index ? handleImageError : undefined
                        }
                      />
                    ) : slideIndex === index ? (
                      <div className="profile-gallery-modal__video-shell">
                        <video
                          ref={(node) => {
                            videoRef.current = node;
                            if (!node) return;
                            node.setAttribute("playsinline", "");
                            node.setAttribute("webkit-playsinline", "");
                          }}
                          className="profile-gallery-modal__video"
                          src={item.url}
                          poster={item.thumbnail}
                          playsInline
                          muted={videoMuted}
                          autoPlay
                          preload="auto"
                          disablePictureInPicture
                          controlsList="nodownload nofullscreen noremoteplayback noplaybackrate"
                          onLoadedMetadata={(event) => {
                            const aspect = readMediaAspect(event.currentTarget);
                            if (aspect) setMediaAspect(aspect);
                          }}
                          onLoadedData={() => {
                            const video = videoRef.current;
                            if (video && Number.isFinite(video.duration)) {
                              const trim = clampVideoTrim(
                                video.duration,
                                item.trimStart ?? 0,
                                item.trimEnd ?? video.duration
                              );
                              trimRef.current = trim;
                              video.currentTime = trim.start;
                              setVideoDuration(trim.duration);
                              setVideoTime(0);
                            }
                            const aspect = readMediaAspect(video);
                            if (aspect) setMediaAspect(aspect);
                            handleMediaReady();
                            void handlePlayVideo();
                          }}
                          onTimeUpdate={(event) => {
                            const video = event.currentTarget;
                            const trim = trimRef.current;
                            if (trim.end > 0 && video.currentTime >= trim.end - 0.04) {
                              video.pause();
                              video.currentTime = trim.start;
                              setVideoPlaying(false);
                              setVideoTime(0);
                              return;
                            }
                            setVideoTime(Math.max(0, video.currentTime - trim.start));
                            if (trim.duration > 0) {
                              setVideoDuration(trim.duration);
                            } else if (Number.isFinite(video.duration)) {
                              setVideoDuration(video.duration);
                            }
                          }}
                          onPlay={() => setVideoPlaying(true)}
                          onEnded={() => {
                            setVideoPlaying(false);
                            setVideoTime(0);
                            const video = videoRef.current;
                            if (video) video.currentTime = trimRef.current.start;
                          }}
                          onPause={(event) => {
                            if (!event.currentTarget.isConnected) return;
                            if (event.currentTarget.seeking) return;
                            setVideoPlaying(false);
                          }}
                        />
                        <FastActivateButton
                          className={cn(
                            "profile-gallery-modal__play",
                            videoPlaying &&
                              "profile-gallery-modal__play--playing"
                          )}
                          data-gallery-protected
                          onActivate={handleTogglePlayback}
                          aria-label={
                            videoPlaying
                              ? `Pause ${item.alt ?? "video"}`
                              : `Play ${item.alt ?? "video"}`
                          }
                        >
                          {videoPlaying ? null : (
                            <span
                              className="profile-gallery-modal__play-icon"
                              aria-hidden
                            >
                              <PlayIcon className="profile-gallery-modal__play-glyph" />
                            </span>
                          )}
                        </FastActivateButton>
                        <div
                          className="profile-gallery-modal__video-ui"
                          data-gallery-protected
                        >
                          <FastActivateButton
                            className="profile-gallery-modal__mute"
                            data-gallery-protected
                            onActivate={handleToggleMute}
                            aria-label={
                              videoMuted ? "Unmute video" : "Mute video"
                            }
                          >
                            {videoMuted ? (
                              <SpeakerOffIcon className="profile-gallery-modal__mute-icon" />
                            ) : (
                              <SpeakerIcon className="profile-gallery-modal__mute-icon" />
                            )}
                          </FastActivateButton>
                          <div className="profile-gallery-modal__scrub">
                            <input
                              type="range"
                              min={0}
                              max={Math.max(videoDuration, 0.01)}
                              step={0.05}
                              value={Math.min(videoTime, videoDuration || 0)}
                              aria-label="Playback position"
                              onChange={(event) => {
                                handleSeek(
                                  Number.parseFloat(event.target.value)
                                );
                              }}
                              className="profile-gallery-modal__scrub-input"
                            />
                            <span className="profile-gallery-modal__time">
                              {formatPlayerClock(videoTime)}
                              <span aria-hidden> · </span>
                              {formatPlayerClock(
                                videoDuration || item.duration || 0
                              )}
                            </span>
                          </div>
                        </div>
                      </div>
                    ) : null}
                  </div>
                ))}
              </div>

              {count > 1 ? (
                <>
                  <FastActivateButton
                    className="profile-gallery-modal__nav profile-gallery-modal__nav--prev"
                    data-gallery-protected
                    aria-label="Previous"
                    onActivate={() => goToSlide(index - 1)}
                  >
                    ‹
                  </FastActivateButton>
                  <FastActivateButton
                    className="profile-gallery-modal__nav profile-gallery-modal__nav--next"
                    data-gallery-protected
                    aria-label="Next"
                    onActivate={() => goToSlide(index + 1)}
                  >
                    ›
                  </FastActivateButton>
                </>
              ) : null}
            </div>

            <footer className="profile-gallery-modal__footer">
              <div
                ref={thumbsRef}
                className="profile-gallery-modal__thumbs"
                data-gallery-protected
                role="tablist"
                aria-label="Gallery thumbnails"
              >
                {media.map((item, thumbIndex) => (
                  <FastActivateButton
                    key={item.id}
                    role="tab"
                    data-thumb-index={thumbIndex}
                    aria-selected={thumbIndex === index}
                    aria-label={item.alt ?? `Media ${thumbIndex + 1}`}
                    className={cn(
                      "profile-gallery-modal__thumb",
                      thumbIndex === index &&
                        "profile-gallery-modal__thumb--active"
                    )}
                    slopPx={MEDIA_TAP_SLOP_PX}
                    onActivate={() => goToSlide(thumbIndex)}
                  >
                    {item.type === "video" && !item.thumbnail ? (
                      <ProfileMediaShimmer />
                    ) : (
                      <GalleryThumbStill src={item.thumbnail ?? item.url} />
                    )}
                    {item.type === "video" ? (
                      <span
                        className="profile-gallery-modal__thumb-badge profile-gallery-modal__thumb-badge--seconds"
                        aria-hidden
                      >
                        {formatClipSecondsLabel(item.duration ?? 0)}
                      </span>
                    ) : null}
                  </FastActivateButton>
                ))}
              </div>
            </footer>
          </>
        )}
      </div>
    </div>,
    document.body
  );
}
