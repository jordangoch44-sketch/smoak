"use client";

import { useEffect, useRef, useState } from "react";
import { FastActivateButton } from "@/components/ui/FastActivateButton";
import { LockIcon, PlusIcon } from "@/components/ui/icons";
import { MEDIA_TAP_SLOP_PX } from "@/hooks/useFastActivate";
import {
  ADD_INTRO_VIDEO_CTA_LABEL,
  isTrainerIntroVideoUnlocked,
  meetCtaLabel,
} from "@/lib/specialist-intro-video";
import { cn } from "@/lib/utils";
import type { Trainer, TrainerIntroVideo } from "@/types";
import { ProfileGalleryModal } from "./ProfileGalleryModal";
import {
  ProfileMediaShimmer,
  useProfileMediaReady,
} from "./ProfileMediaShimmer";
import { ProfileHeroBio } from "./ProfileHeroBio";
import { ProfileSection } from "./ProfileSection";
import { ProfileSectionHeader } from "./ProfileSectionHeader";

interface ProfileOverviewAboutProps {
  trainer: Trainer;
  variant?: "public" | "specialist-live";
  /** Owner Live — Free intro-video teaser. Never used on Marketplace. */
  lockedPreviewIntro?: TrainerIntroVideo;
  /** Owner Live — empty intro slot. Never Marketplace. */
  onAddIntroVideo?: () => void;
  onUpgrade?: () => void;
}

/** About text beside the intro video, at the top of Overview. */
export function ProfileOverviewAbout({
  trainer,
  variant = "public",
  lockedPreviewIntro,
  onAddIntroVideo,
  onUpgrade,
}: ProfileOverviewAboutProps) {
  const isSpecialistLive = variant === "specialist-live";
  const bio = typeof trainer.bio === "string" ? trainer.bio.trim() : "";
  const introUnlocked = isTrainerIntroVideoUnlocked(trainer);
  const liveIntro = introUnlocked ? trainer.introVideo : undefined;
  const lockedIntro =
    isSpecialistLive && !introUnlocked ? lockedPreviewIntro : undefined;
  const introVideo = liveIntro?.src?.trim()
    ? liveIntro
    : lockedIntro?.src?.trim()
      ? lockedIntro
      : undefined;
  const introLocked = Boolean(introVideo && lockedIntro && !liveIntro);
  const canAddIntro =
    isSpecialistLive &&
    introUnlocked &&
    !introVideo &&
    Boolean(onAddIntroVideo);
  const showMedia = Boolean(introVideo || canAddIntro);
  const meetLabel = canAddIntro
    ? ADD_INTRO_VIDEO_CTA_LABEL
    : meetCtaLabel(trainer);
  const poster = introVideo?.poster?.trim() ?? "";
  const previewSrc =
    introVideo && !introLocked ? introVideo.src.trim() : "";
  const mediaSrc = previewSrc || poster;
  const { ready: mediaReady, markReady: markMediaReady, bind: bindMedia } =
    useProfileMediaReady(mediaSrc);
  const mediaWaiting = Boolean(mediaSrc) && !mediaReady;
  const [introOpen, setIntroOpen] = useState(false);
  const mediaRef = useRef<HTMLButtonElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const visibleRef = useRef(false);
  const introOpenRef = useRef(false);
  introOpenRef.current = introOpen;

  useEffect(() => {
    const node = mediaRef.current;
    const video = videoRef.current;
    if (!node || !video || !previewSrc) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const sync = (visible: boolean) => {
      visibleRef.current = visible;
      if (!visible || introOpenRef.current || document.hidden) {
        video.pause();
        return;
      }
      video.muted = true;
      video.preload = "auto";
      const play = video.play();
      if (play) void play.catch(() => {});
    };

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[entries.length - 1];
        sync(Boolean(entry && entry.isIntersecting && entry.intersectionRatio >= 0.6));
      },
      { threshold: [0, 0.6, 1] }
    );
    observer.observe(node);

    const onVisibility = () => sync(visibleRef.current);
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      observer.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
      video.pause();
    };
  }, [previewSrc]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !previewSrc) return;
    if (introOpen || !visibleRef.current || document.hidden) {
      video.pause();
      return;
    }
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    video.muted = true;
    const play = video.play();
    if (play) void play.catch(() => {});
  }, [introOpen, previewSrc]);

  if (!bio && !showMedia) return null;

  return (
    <>
      <ProfileSection
        variant="panel"
        aria-label="About me"
        className={cn("profile-about", showMedia && "profile-about--split")}
      >
        {showMedia ? (
          <FastActivateButton
            ref={mediaRef}
            className={cn(
              "smoac-control profile-about__media",
              introLocked && "profile-about__media--locked"
            )}
            aria-label={
              canAddIntro
                ? "Add intro video"
                : introLocked
                  ? `${meetLabel}, locked on Free. Upgrade to show on Marketplace.`
                  : `Play intro video, ${meetLabel}`
            }
            slopPx={MEDIA_TAP_SLOP_PX}
            onActivate={() => {
              if (canAddIntro) {
                onAddIntroVideo?.();
                return;
              }
              if (introLocked) {
                onUpgrade?.();
                return;
              }
              setIntroOpen(true);
            }}
          >
            {mediaWaiting ? <ProfileMediaShimmer /> : null}
            {previewSrc ? (
              <video
                ref={(node) => {
                  videoRef.current = node;
                  bindMedia(node);
                }}
                className={cn(
                  "profile-about__poster profile-media-fade",
                  mediaWaiting && "profile-media--pending"
                )}
                src={previewSrc}
                poster={poster || undefined}
                muted
                playsInline
                loop
                preload="none"
                disablePictureInPicture
                aria-hidden
                onLoadedData={markMediaReady}
                onError={markMediaReady}
              />
            ) : poster ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                ref={bindMedia}
                src={poster}
                alt=""
                className={cn(
                  "profile-about__poster profile-media-fade",
                  mediaWaiting && "profile-media--pending"
                )}
                onLoad={markMediaReady}
                onError={markMediaReady}
              />
            ) : null}
            {canAddIntro || introLocked ? (
              <span className="profile-about__play" aria-hidden>
                {canAddIntro ? (
                  <PlusIcon className="profile-about__play-icon" />
                ) : (
                  <LockIcon className="profile-about__play-icon" />
                )}
              </span>
            ) : null}
          </FastActivateButton>
        ) : null}
        <div className="profile-about__copy">
          <ProfileSectionHeader title="About Me" />
          {bio ? <ProfileHeroBio bio={bio} lines={4} /> : null}
        </div>
      </ProfileSection>

      <ProfileGalleryModal
        open={introOpen}
        media={
          introVideo
            ? [
                {
                  id: "intro-video",
                  type: "video",
                  url: introVideo.src,
                  thumbnail: introVideo.poster,
                  duration: introVideo.duration,
                  alt: meetLabel,
                },
              ]
            : []
        }
        trainerName={trainer.name}
        onClose={() => setIntroOpen(false)}
      />
    </>
  );
}
