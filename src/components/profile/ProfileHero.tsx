"use client";

import { useCallback, useEffect, useState, type CSSProperties } from "react";
import type { Trainer } from "@/types";
import type { TrainerCityRanking } from "@/data/city-rankings";
import { formatIndexableProviderLocation } from "@/lib/seo/specialist-search-places";
import {
  getProfileGalleryMedia,
  resolveGalleryIndexForUrl,
} from "@/lib/trainer-gallery";
import { formatClipSecondsLabel } from "@/lib/media/video-file";
import { specialistMediaLimitsForPlan } from "@/lib/specialist-media-limits";
import { isTrainerProPlus } from "@/lib/specialist-premium";
import {
  getProfileAccentRgb,
  normalizeProfileStyle,
} from "@/lib/specialist-profile-style";
import { isTrainerVerified } from "@/lib/trainer-sponsorship";
import { SessionPrice } from "@/components/ui/SessionPrice";
import { ProfileRevealName } from "@/components/profile/ProfileRevealName";
import { useProfileCardReveal } from "@/hooks/useProfileCardReveal";
import { VerifiedBadgeMark } from "@/components/ui/VerifiedBadgeMark";
import {
  FREE_FIRST_SESSION_CLAIM_LABEL,
  isTrainerFreeFirstSessionEligible,
} from "@/lib/free-first-session";
import { TrainerDistanceLabel } from "@/components/trainers/TrainerDistanceLabel";
import { TrainerProfessionLabel } from "@/components/trainers/TrainerProfessionLabel";
import {
  CalendarIcon,
  SendIcon,
  TicketIcon,
} from "@/components/ui/icons";
import { FastActivateButton } from "@/components/ui/FastActivateButton";
import { MEDIA_TAP_SLOP_PX } from "@/hooks/useFastActivate";
import { ProfileHeroCoverGallery } from "./ProfileHeroCoverGallery";
import { ProfileStill } from "./ProfileMediaShimmer";
import { ProfileHeroAvatar } from "./ProfileHeroAvatar";
import { ProfileGalleryModal } from "./ProfileGalleryModal";
import { ProfileHeroToolbar } from "./ProfileHeroToolbar";
import { ProfileRankBadge } from "./ProfileRankBadge";
import { ProfileReviewMeta } from "./ProfileReviewMeta";
import type { SpecialistReviewAggregate } from "@/lib/reviews/specialist-review-types";
import {
  hasSessionPrice,
  resolveTrainerSessionPriceRange,
} from "@/lib/session-price";
import { TRAINER_INQUIRY_UNAVAILABLE_MESSAGE } from "@/lib/inquiry/inquiry-unavailable";
import { cn } from "@/lib/utils";

interface ProfileHeroProps {
  trainer: Trainer;
  smoacAggregate?: SpecialistReviewAggregate | null;
  cityRanking?: TrainerCityRanking | null;
  canLeaveReview?: boolean;
  hasOwnReview?: boolean;
  onLeaveReview?: () => void;
  /** Dashboard Live tab — same client hero, minus sheet toolbar (close/save would leave the dashboard) */
  variant?: "public" | "specialist-live";
  /** Live tab — Edit chip on the circular profile photo */
  onEditProfilePhoto?: () => void;
  /** Public profile — claim CTA opens inquire */
  onClaimFreeSession?: () => void;
  /** Opens the inquiry sheet. */
  onInquire: () => void;
  /** Opens the consultation request. */
  onBookConsultation?: () => void;
}

export function ProfileHero({
  trainer,
  smoacAggregate,
  cityRanking = null,
  canLeaveReview,
  hasOwnReview,
  onLeaveReview,
  variant = "public",
  onEditProfilePhoto,
  onClaimFreeSession,
  onInquire,
  onBookConsultation,
}: ProfileHeroProps) {
  const isSpecialistLive = variant === "specialist-live";
  const inquiriesOpen =
    isSpecialistLive || trainer.acceptsInquiries !== false;
  const ranking = cityRanking;
  const isProPlus = isTrainerProPlus(trainer);
  const mediaLimits = specialistMediaLimitsForPlan(
    trainer.isPremium === true || isProPlus,
    isProPlus
  );
  const rawGalleryMedia = getProfileGalleryMedia(
    trainer.gallery,
    trainer.galleryImages,
    trainer.heroImage
  );
  let liveImages = 0;
  let liveVideos = 0;
  const galleryMedia = rawGalleryMedia.filter((item) => {
    if (item.type === "video") {
      if (!isProPlus || liveVideos >= mediaLimits.videos) return false;
      liveVideos += 1;
      return true;
    }
    if (liveImages >= mediaLimits.images) return false;
    liveImages += 1;
    return true;
  });
  const isPaidPlan = trainer.isPremium === true || isProPlus;
  const showGalleryStrip = galleryMedia.length >= 2;
  const [galleryOpen, setGalleryOpen] = useState(false);
  const [galleryIndex, setGalleryIndex] = useState(0);
  const [coverReady, setCoverReady] = useState(false);
  const showSessionPrice = hasSessionPrice(
    resolveTrainerSessionPriceRange(trainer)
  );
  const showFreeSession = isTrainerFreeFirstSessionEligible(trainer);
  const showPricing = showSessionPrice || showFreeSession;
  const cardReveal = useProfileCardReveal(trainer, !isSpecialistLive);
  const leaveReview =
    !isSpecialistLive && canLeaveReview && onLeaveReview
      ? onLeaveReview
      : undefined;

  useEffect(() => {
    setCoverReady(false);
  }, [trainer.id]);

  const openGallery = useCallback(
    (startUrl?: string) => {
      setGalleryIndex(
        startUrl ? resolveGalleryIndexForUrl(galleryMedia, startUrl) : 0
      );
      setGalleryOpen(true);
    },
    [galleryMedia]
  );

  const closeGallery = useCallback(() => {
    setGalleryOpen(false);
  }, []);

  const style = normalizeProfileStyle(trainer.profileStyle);
  const accentRgb = getProfileAccentRgb(style.accent);
  const styleVars = {
    "--profile-accent-rgb": accentRgb,
  } as CSSProperties;

  return (
    <>
      <section
        className={cn(
          "profile-hero relative w-full",
          `profile-hero--accent-${style.accent}`,
          `profile-hero--font-${style.nameFont}`
        )}
        style={styleVars}
        data-profile-accent={style.accent}
        data-profile-name-font={style.nameFont}
        data-tour={isSpecialistLive ? "client-view" : undefined}
      >
        <div className="profile-hero__stage relative w-full">
          {isSpecialistLive ? null : (
            <ProfileHeroToolbar
              trainerId={trainer.id}
              trainerName={trainer.name}
              slug={trainer.slug}
              instagram={isPaidPlan ? trainer.social?.instagram : null}
            />
          )}
          <ProfileHeroCoverGallery
            slides={galleryMedia.map((item) =>
              item.type === "video"
                ? {
                    type: "video" as const,
                    src: item.url,
                    poster: item.thumbnail,
                    trimStart: item.trimStart,
                    trimEnd: item.trimEnd,
                  }
                : { type: "image" as const, src: item.url }
            )}
            trainerName={trainer.name}
            fallbackHeroImage={trainer.heroImage}
            slideshowFrames={trainer.gallerySlideshowFrames}
            onActiveReadyChange={setCoverReady}
          />
          <div
            className="profile-hero__scrim profile-hero__scrim--top absolute inset-x-0 top-0 z-[1] h-[42%]"
            aria-hidden
          />
          <div className="profile-hero__scrim absolute inset-0 z-[1]" aria-hidden />
          <div
            className="profile-hero__scrim-fade absolute inset-x-0 bottom-0 z-[1] h-[72%]"
            aria-hidden
          />
          {coverReady ? null : (
            <span className="profile-media-shimmer profile-hero-cover-shimmer" aria-hidden />
          )}

          <div className="profile-hero__identity absolute inset-x-0 bottom-0 z-10">
            <div className="mx-auto max-w-7xl profile-hero__identity-inner px-4 sm:px-6">
              <div className="profile-hero__identity-row">
                <ProfileHeroAvatar
                  src={trainer.image}
                  name={trainer.name}
                  frame={style.avatarFrame}
                  onEdit={
                    isSpecialistLive && onEditProfilePhoto
                      ? onEditProfilePhoto
                      : undefined
                  }
                  rankBadge={
                    ranking ? (
                      <ProfileRankBadge ranking={ranking} placement="avatar" />
                    ) : null
                  }
                />
                <div className="profile-hero__identity-copy min-w-0 flex-1">
                  <div className="profile-hero__name-row">
                    {isTrainerVerified(trainer) ? (
                      <VerifiedBadgeMark
                        className="profile-verified-mark"
                        iconClassName="profile-verified-mark__icon"
                      />
                    ) : null}
                    <h1
                      className={cn(
                        "profile-hero__name",
                        `profile-hero__name--font-${style.nameFont}`
                      )}
                    >
                      <ProfileRevealName name={trainer.name} phase={cardReveal} />
                    </h1>
                  </div>
                  <TrainerProfessionLabel
                    trainer={trainer}
                    className="profile-hero__profession"
                  />
                  <p className="profile-hero__location">
                    {formatIndexableProviderLocation(trainer)}
                  </p>
                  <TrainerDistanceLabel
                    trainer={trainer}
                    showIcon
                    className="profile-hero__distance"
                  />
                </div>
              </div>
            </div>
          </div>
        </div>

        <div className="profile-hero__content relative px-4 pb-5 sm:px-6 sm:pb-7 lg:pb-8">
          <div className="mx-auto max-w-7xl">
            {showGalleryStrip ? (
              <div
                className="profile-hero__gallery"
                aria-label={
                  galleryMedia.some((item) => item.type === "video")
                    ? "Photos and videos"
                    : "Photos"
                }
              >
                <div className="profile-hero__gallery-track">
                  {galleryMedia.map((item, index) => {
                    const isVideo = item.type === "video";
                    const preview = isVideo ? item.thumbnail || "" : item.url;
                    return (
                      <FastActivateButton
                        key={item.id || item.url}
                        className="profile-hero__gallery-tile"
                        aria-label={
                          isVideo
                            ? `Play video ${index + 1}`
                            : `Open photo ${index + 1}`
                        }
                        slopPx={MEDIA_TAP_SLOP_PX}
                        onActivate={() => openGallery(item.url)}
                      >
                        {preview ? <ProfileStill src={preview} /> : null}
                        {isVideo ? (
                          <span className="profile-hero__gallery-seconds">
                            {formatClipSecondsLabel(item.duration ?? 0)}
                          </span>
                        ) : null}
                      </FastActivateButton>
                    );
                  })}
                </div>
              </div>
            ) : null}

            <div className="profile-hero__offer">
              <div className="profile-hero__offer-row">
                <ProfileReviewMeta
                  trainer={trainer}
                  smoacAggregate={smoacAggregate}
                  hasOwnReview={isSpecialistLive ? false : hasOwnReview}
                  onLeaveReview={leaveReview}
                />
                {showPricing ? (
                  <>
                    <span className="profile-hero__offer-rule" aria-hidden />
                    <div className="profile-hero__meta-offer">
                      {showSessionPrice ? (
                        <SessionPrice
                          trainer={trainer}
                          variant="hero"
                          className="profile-hero__meta-price shrink-0"
                          reveal={
                            cardReveal === "idle" ? undefined : cardReveal
                          }
                        />
                      ) : null}
                      {showFreeSession ? (
                        onClaimFreeSession ? (
                          <FastActivateButton
                            className="smoac-control profile-hero__free-session"
                            aria-label="Free session"
                            onActivate={onClaimFreeSession}
                          >
                            <span className="profile-hero__free-session-label">
                              {FREE_FIRST_SESSION_CLAIM_LABEL}
                            </span>
                            <TicketIcon className="profile-hero__free-session-icon" />
                          </FastActivateButton>
                        ) : (
                          <span className="profile-hero__free-session">
                            <span className="profile-hero__free-session-label">
                              {FREE_FIRST_SESSION_CLAIM_LABEL}
                            </span>
                            <TicketIcon className="profile-hero__free-session-icon" />
                          </span>
                        )
                      ) : null}
                    </div>
                  </>
                ) : null}
              </div>
              <div className="profile-hero__offer-actions">
                {inquiriesOpen ? (
                  <>
                    <FastActivateButton
                      className="smoac-control profile-hero__inquire"
                      onActivate={onInquire}
                    >
                      <SendIcon className="profile-hero__offer-icon" />
                      Contact this trainer
                    </FastActivateButton>
                    <FastActivateButton
                      className="smoac-control profile-hero__consult"
                      onActivate={onBookConsultation ?? (() => undefined)}
                    >
                      <CalendarIcon className="profile-hero__offer-icon" />
                      Book Consultation
                    </FastActivateButton>
                  </>
                ) : (
                  <p className="profile-hero__inquiry-closed" role="status">
                    {TRAINER_INQUIRY_UNAVAILABLE_MESSAGE}
                  </p>
                )}
              </div>
              {!isSpecialistLive && hasOwnReview ? (
                <p className="profile-hero__reviewed-status">
                  You reviewed this specialist
                </p>
              ) : null}
            </div>

          </div>
        </div>
      </section>

      <ProfileGalleryModal
        open={galleryOpen}
        media={galleryMedia}
        initialIndex={galleryIndex}
        trainerName={trainer.name}
        onClose={closeGallery}
      />

    </>
  );
}
