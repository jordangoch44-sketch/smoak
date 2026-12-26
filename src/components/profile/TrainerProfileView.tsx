"use client";

import { useEffect, useState, type CSSProperties } from "react";
import type { Trainer, TrainerIntroVideo } from "@/types";
import type { TrainerCityRanking } from "@/data/city-rankings";
import { useHydrated } from "@/hooks/useHydrated";
import { useSpecialistReviews } from "@/hooks/useSpecialistReviews";
import { isTrainerFreeFirstSessionEligible } from "@/lib/free-first-session";
import { isLeaveReviewQuery } from "@/lib/reviews/leave-review-href";
import { publicSpecialistFaqs } from "@/lib/specialist-faqs";
import { trainerHasClientResults } from "@/lib/trainer-media";
import {
  getProfileAccentRgb,
  normalizeProfileStyle,
} from "@/lib/specialist-profile-style";
import { ProfileFaqs } from "./ProfileFaqs";
import { ProfileDiscoveryRails } from "./ProfileDiscoveryRails";
import { ProfileHero } from "./ProfileHero";
import { ProfilePricing } from "./ProfilePricing";
import { ProfileSessionExperience } from "./ProfileSessionExperience";
import {
  ProfileSheetTabs,
  type ProfileSheetTabId,
} from "./ProfileSheetTabs";
import { ProfileTrainerSpecs } from "./ProfileTrainerSpecs";
import { ProfileTransformations } from "./ProfileTransformations";
import { SmoacReviewsSection } from "./SmoacReviewsSection";

/**
 * Marketplace specialist profile body — Live dashboard and /trainers/[id]
 * render this same tree so an edit updates both views.
 */
export function TrainerProfileView({
  trainer,
  cityRanking = null,
  variant = "public",
  lockedPreviewIntro,
  onClaimFreeSession,
  onInquire,
  onBookConsultation,
  onEditProfilePhoto,
  onAddIntroVideo,
  onUpgrade,
}: {
  trainer: Trainer;
  cityRanking?: TrainerCityRanking | null;
  variant?: "public" | "specialist-live";
  /** Owner Live only — Free intro-video teaser; never passed on Marketplace. */
  lockedPreviewIntro?: TrainerIntroVideo;
  onClaimFreeSession?: () => void;
  onInquire: () => void;
  onBookConsultation?: () => void;
  /** Live View only — owner can edit their own profile photo. */
  onEditProfilePhoto?: () => void;
  /** Live View only — Pro / trial empty intro chip. Never Marketplace. */
  onAddIntroVideo?: () => void;
  onUpgrade?: () => void;
}) {
  const hydrated = useHydrated();
  const isSpecialistLive = variant === "specialist-live";
  const [sheetTab, setSheetTab] = useState<ProfileSheetTabId>("overview");
  const [pendingReviewScroll, setPendingReviewScroll] = useState(false);
  const {
    aggregate,
    reviews: smoacReviews,
    hasMore,
    loadingMore,
    loadMore,
    sort,
    setSort,
    ownReview,
    canLeaveReview,
    applySubmittedReview,
  } = useSpecialistReviews(trainer.id);

  const profileStyle = normalizeProfileStyle(trainer.profileStyle);
  const pageStyle = {
    "--profile-accent-rgb": getProfileAccentRgb(profileStyle.accent),
  } as CSSProperties;
  const offersFreeFirstSession = isTrainerFreeFirstSessionEligible(trainer);
  const hasClientResults = trainerHasClientResults(trainer);
  const hasPublicFaqs = publicSpecialistFaqs(trainer.faqAnswers).length > 0;

  useEffect(() => {
    if (!hasClientResults && sheetTab === "results") {
      setSheetTab("overview");
    }
  }, [hasClientResults, sheetTab]);

  useEffect(() => {
    if (!hasPublicFaqs && sheetTab === "faqs") {
      setSheetTab("overview");
    }
  }, [hasPublicFaqs, sheetTab]);

  useEffect(() => {
    if (!hydrated || isSpecialistLive) return;
    let params: URLSearchParams;
    try {
      params = new URLSearchParams(window.location.search);
    } catch {
      return;
    }
    if (!isLeaveReviewQuery(params.get("review"))) return;

    setSheetTab("reviews");
    setPendingReviewScroll(true);

    /* Strip after this effect commits. Clearing in the effect itself drops
     * the query during React strict remount, so the reviews tab never stays open. */
    const timeout = window.setTimeout(() => {
      try {
        const nextParams = new URLSearchParams(window.location.search);
        if (!isLeaveReviewQuery(nextParams.get("review"))) return;
        nextParams.delete("review");
        const next = `${window.location.pathname}${
          nextParams.toString() ? `?${nextParams.toString()}` : ""
        }${window.location.hash}`;
        window.history.replaceState({}, "", next);
      } catch {
        /* ignore malformed URL */
      }
    }, 0);

    return () => window.clearTimeout(timeout);
  }, [hydrated, isSpecialistLive, trainer.id]);

  useEffect(() => {
    if (!pendingReviewScroll || sheetTab !== "reviews") return;
    const node = document.getElementById("smoac-leave-review");
    if (!node) return;
    node.scrollIntoView({ behavior: "smooth", block: "center" });
    setPendingReviewScroll(false);
  }, [pendingReviewScroll, sheetTab, canLeaveReview]);

  return (
    <div
      className="profile-page--styled skeleton-handoff-in"
      style={pageStyle}
      data-profile-accent={profileStyle.accent}
      data-profile-name-font={profileStyle.nameFont}
    >
      <ProfileHero
        trainer={trainer}
        variant={variant}
        smoacAggregate={aggregate}
        cityRanking={cityRanking}
        canLeaveReview={isSpecialistLive ? false : canLeaveReview}
        hasOwnReview={isSpecialistLive ? false : Boolean(ownReview)}
        onLeaveReview={
          isSpecialistLive
            ? undefined
            : () => {
                setSheetTab("reviews");
                setPendingReviewScroll(true);
              }
        }
        onClaimFreeSession={
          offersFreeFirstSession ? onClaimFreeSession : undefined
        }
        onInquire={onInquire}
        onBookConsultation={onBookConsultation}
        onEditProfilePhoto={
          isSpecialistLive ? onEditProfilePhoto : undefined
        }
      />

      <div className="mx-auto max-w-7xl px-4 pb-16 pt-3 sm:px-6 sm:pb-20 sm:pt-5 lg:py-12">
        <div className="profile-content profile-content--streamlined min-w-0 max-w-3xl">
          <ProfileSheetTabs
            value={sheetTab}
            onChange={setSheetTab}
            overview={
              <ProfileTrainerSpecs
                trainer={trainer}
                variant={variant}
                lockedPreviewIntro={
                  isSpecialistLive ? lockedPreviewIntro : undefined
                }
                onAddIntroVideo={
                  isSpecialistLive ? onAddIntroVideo : undefined
                }
                onUpgrade={isSpecialistLive ? onUpgrade : undefined}
              />
            }
            services={
              <>
                <ProfileSessionExperience trainer={trainer} />
                <ProfilePricing trainer={trainer} />
              </>
            }
            results={
              hasClientResults ? (
                <ProfileTransformations trainer={trainer} />
              ) : null
            }
            faqs={hasPublicFaqs ? <ProfileFaqs trainer={trainer} /> : null}
            reviews={
              <SmoacReviewsSection
                specialistId={trainer.id}
                specialistName={trainer.name}
                aggregate={aggregate}
                reviews={smoacReviews}
                hasMore={hasMore}
                loadingMore={loadingMore}
                onLoadMore={() => void loadMore()}
                sort={sort}
                onSortChange={setSort}
                onSubmitted={applySubmittedReview}
                canLeaveReview={canLeaveReview}
                trainer={trainer}
              />
            }
          />

          {isSpecialistLive ? null : <ProfileDiscoveryRails trainer={trainer} />}
        </div>
      </div>
    </div>
  );
}
