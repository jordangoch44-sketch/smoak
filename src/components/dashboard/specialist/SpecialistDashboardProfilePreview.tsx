"use client";

import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { createPortal } from "react-dom";
import { MAIN_PROFESSION_CATEGORIES } from "@/data/professions";
import {
  SpecialistIgStyleProfileEditor,
  type IgEditRowId,
} from "@/components/dashboard/specialist/SpecialistIgStyleProfileEditor";
import { SpecialistIgBillingSheet } from "@/components/dashboard/specialist/SpecialistIgBillingSheet";
import { SpecialistIgPlanSheet } from "@/components/dashboard/specialist/SpecialistIgPlanSheet";
import { SpecialistInquiriesInbox } from "@/components/dashboard/specialist/SpecialistInquiriesInbox";
import { SpecialistReviewScrollOverlay } from "@/components/dashboard/specialist/SpecialistReviewScrollOverlay";
import { SpecialistProfileMediaEditor } from "@/components/dashboard/specialist/SpecialistProfileMediaEditor";
import { ProfileMediaUploadField } from "@/components/dashboard/specialist/ProfileMediaUploadField";
import { SpecialistTransformationsEditor } from "@/components/dashboard/specialist/SpecialistTransformationsEditor";
import { SpecialistIntroVideoEditor } from "@/components/dashboard/specialist/SpecialistIntroVideoEditor";
import { TrainerProfileView } from "@/components/profile/TrainerProfileView";
import { SpecialistTrainingOptionsFields } from "@/components/auth/specialist/SpecialistTrainingOptionsFields";
import { MarketplaceSpecialtyPicker } from "@/components/auth/specialist/MarketplaceSpecialtyPicker";
import { SpecialistWorkSpotFields } from "@/components/dashboard/specialist/SpecialistWorkSpotFields";
import { SpecialistRightFitFields } from "@/components/dashboard/specialist/SpecialistRightFitFields";
import { SpecialistFaqFields } from "@/components/dashboard/specialist/SpecialistFaqFields";
import { SmoacSavingMark } from "@/components/brand/SmoacSavingMark";
import { FastActivateButton } from "@/components/ui/FastActivateButton";
import {
  ChevronLeftIcon,
  MenuPencilIcon,
} from "@/components/ui/icons";
import { useToast } from "@/components/ui/toast";
import { useManagedSpecialistProfile } from "@/hooks/useManagedSpecialistProfile";
import { useSpecialistSettingsFieldFocus } from "@/hooks/useSpecialistSettingsFieldFocus";
import { useSpecialistSettingsKeyboard } from "@/hooks/useSpecialistSettingsKeyboard";
import { useTrainerWithOverrides } from "@/hooks/useTrainerWithOverrides";
import {
  PROFILE_ACCENT_OPTIONS,
  type ProfileAccentId,
} from "@/lib/specialist-profile-style";
import {
  EMPTY_CERTIFICATION,
  cloneSpecialistProfileEditForm,
  overlayProfileSectionDraft,
} from "@/lib/specialist-profile-overrides";
import {
  applyPrimaryWorkSpot,
  applySecondaryWorkSpot,
  clearSecondaryWorkSpot,
  hasWorkSpotContent,
  primaryWorkSpotFromForm,
  secondaryWorkSpotFromForm,
} from "@/lib/specialist-work-spots";
import { cn } from "@/lib/utils";
import type { SpecialistProfileEditForm } from "@/types/specialist-profile-edit";
import type { SpecialistServiceType } from "@/types/specialist-service-area";
import {
  parseTravelToClients,
  SPECIALIST_SERVICE_TYPE_OPTIONS,
  TRAVEL_TO_CLIENTS_OPTIONS,
} from "@/types/specialist-service-area";
import {
  COACHING_STYLE_OPTIONS,
  formatCoachingStyleSelection,
  GENDER_OPTIONS,
  parseCoachingStyleSelection,
} from "@/constants/specialist-onboarding-options";
import { parseGender } from "@/lib/gender";
import { canonicalizeProfessionLabel } from "@/lib/profession-category";
import { ProfileEditChipGroup } from "@/components/dashboard/specialist/ProfileEditSection";
import { SpecialistPricingFields } from "@/components/dashboard/specialist/SpecialistPricingOfferingsFields";
import { FREE_FIRST_SESSION_LABEL, trainerOffersFreeFirstSession } from "@/lib/free-first-session";
import type { Trainer } from "@/types/trainer";
import type { TrainerCityRanking } from "@/data/city-rankings";
import type { SpecialistLead } from "@/types/specialist-dashboard";
import {
  SPECIALIST_DASHBOARD_EDIT_HREF,
  SPECIALIST_DASHBOARD_INQUIRIES_HREF,
  SPECIALIST_DASHBOARD_PATH,
  SPECIALIST_DASHBOARD_PROFILE_TAB_HREF,
} from "@/lib/auth-routes";
import { isMonetizationEnabled } from "@/lib/monetization";
import { parseMembershipPlan } from "@/lib/specialist-premium";
import {
  applyPublicMembershipVisibility,
  resolveOwnerLiveLockedIntro,
} from "@/lib/specialist-public-listing";
import { getApprovedSpecialistProfileById } from "@/lib/approved-specialist-profiles-store";
import { overlayGoogleSocialIfMissing } from "@/lib/google-reviews-display";
import { trainerMatchesPublicKey } from "@/lib/trainer-profile-path";
import { updatePassword } from "@/lib/auth/marketplace-auth";
import { PasswordInput } from "@/components/ui/PasswordInput";

type ProfilePreviewMode = "edit" | "live" | "inquiries";
const LOCK_CLASS = "specialist-live-edit-open";
const EDIT_PAGE_LOCK_CLASS = "specialist-edit-profile-open";
const MIN_PASSWORD_LENGTH = 8;
const LIVE_PAGE_LOCK_CLASS = "specialist-live-profile-open";
const LIVE_PROFILE_ANCHOR_ID = "specialist-live-profile";

function previewModeFromSearch(
  viewParam: string,
  conversationParam: string
): ProfilePreviewMode {
  if (conversationParam || viewParam === "inquiries") return "inquiries";
  if (viewParam === "edit") return "edit";
  return "live";
}

type SectionId =
  | "hero"
  | "intro-video"
  | "videos"
  | "avatar"
  | "name"
  | "headline"
  | "profession"
  | "transformations"
  | "specialties"
  | "bio"
  | "philosophy"
  | "faqs"
  | "ideal-clients"
  | "service-area"
  | "session-experience"
  | "credentials"
  | "social"
  | "pricing"
  | "free-first-session"
  | "contact"
  | "gender"
  | "profile-style";

const SECTION_TITLES: Record<SectionId, string> = {
  hero: "Pics/Vids/Slideshow",
  "intro-video": "Intro video",
  videos: "Videos",
  avatar: "Profile photo",
  name: "Business name",
  headline: "Headline",
  profession: "Category",
  transformations: "Client Results",
  specialties: "Specialties",
  bio: "Bio",
  philosophy: "Coaching style",
  faqs: "FAQs",
  "ideal-clients": "Are we the right fit?",
  "service-area": "Service area & location",
  "session-experience": "Training options",
  credentials: "Credentials",
  social: "Connect",
  pricing: "Pricing",
  "free-first-session": FREE_FIRST_SESSION_LABEL,
  contact: "Account details",
  gender: "Gender",
  "profile-style": "Ambience glow",
};

interface SpecialistDashboardProfilePreviewProps {
  trainer: Trainer;
  editable?: boolean;
  isPremium?: boolean;
  isProPlus?: boolean;
  isLivePublished?: boolean;
  chromeStatus?: "live" | "pending";
  reviewLocked?: boolean;
  focusSection?: string | null;
  onClearFocus?: () => void;
  onUpgrade?: () => void;
  onSignOut?: () => void;
  onReplayWalkthrough?: () => void;
  cityRanking?: TrainerCityRanking | null;
  inquiryLeads?: SpecialistLead[];
  inquiriesLoading?: boolean;
  inquirySenderUserId?: string;
  initialConversationId?: string | null;
  onOpenInquiryLead?: (lead: SpecialistLead) => void;
  onCloseInquiryThread?: () => void;
  onHideInquiryLead?: (id: string) => void | Promise<void>;
  onMarkInquiryLeadsRead?: (ids: string[]) => void | Promise<void>;
  onMarkInquiryLeadsUnread?: (ids: string[]) => void | Promise<void>;
}

function mapTargetSectionToSectionId(target: string | null | undefined): SectionId | null {
  if (!target) return null;
  const lower = target.toLowerCase().trim();
  switch (lower) {
    case "photo":
    case "avatar":
    case "picture":
    case "profile-photo":
      return "avatar";
    case "hero":
    case "slideshow":
    case "pictures":
    case "videos":
    case "video":
      return "hero";
    case "intro-video":
    case "intro":
    case "meet":
      return "intro-video";
    case "name":
    case "business-name":
      return "name";
    case "headline":
    case "title":
      return "headline";
    case "profession":
    case "category":
      return "profession";
    case "price":
    case "pricing":
    case "rates":
      return "pricing";
    case "free-first-session":
    case "free-first":
    case "first-session":
      return "free-first-session";
    case "bio":
    case "about":
      return "bio";
    case "booking":
    case "session-experience":
    case "experience-booking":
    case "training-options":
      return "session-experience";
    case "specialties":
    case "specialty":
      return "specialties";
    case "location":
    case "service-area":
    case "city":
    case "zip":
      return "service-area";
    case "credentials":
    case "certifications":
      return "credentials";
    case "transformations":
      return "transformations";
    case "social":
    case "links":
      return "social";
    case "contact":
    case "phone":
    case "email":
    case "account":
    case "account-details":
    case "password":
      return "contact";
    case "gender":
      return "gender";
    case "profile-style":
    case "style":
      return "profile-style";
    case "featured-specialties":
      return "specialties";
    case "philosophy":
    case "coaching-style":
      return "philosophy";
    case "ideal-clients":
    case "ideal":
      return "ideal-clients";
    case "faqs":
    case "faq":
      return "faqs";
    default:
      return null;
  }
}

function LiveEditSheet({
  title,
  saving,
  onClose,
  onSave,
  children,
  variant = "default",
  isLiveListing = false,
  subtitle,
  saveLabel,
  saveAttention = false,
}: {
  title: string;
  saving: boolean;
  onClose: () => void;
  onSave: () => void;
  children: ReactNode;
  variant?: "default" | "photos" | "pricing" | "intro";
  isLiveListing?: boolean;
  subtitle?: string;
  saveLabel?: string;
  saveAttention?: boolean;
}) {
  const titleId = useId();
  const sheetRef = useRef<HTMLDivElement>(null);
  const [mounted, setMounted] = useState(false);
  const [focusRoot, setFocusRoot] = useState<HTMLDivElement | null>(null);
  const setSheetNode = useCallback((node: HTMLDivElement | null) => {
    sheetRef.current = node;
    setFocusRoot((current) => (current === node ? current : node));
  }, []);
  useSpecialistSettingsFieldFocus(focusRoot);
  const pickerGuardUntilRef = useRef(0);
  const pickerOpenRef = useRef(false);
  useSpecialistSettingsKeyboard(focusRoot, pickerOpenRef);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    document.body.classList.add(LOCK_CLASS);
    document.documentElement.classList.add(LOCK_CLASS);
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || saving) return;
      if (document.querySelector(".profile-photo-cropper")) return;
      onClose();
    };
    const fileInputFrom = (event: Event): HTMLInputElement | null => {
      const target = event.target;
      if (target instanceof HTMLInputElement && target.type === "file") {
        return target;
      }
      if (target instanceof Element) {
        const input = target
          .closest("label")
          ?.querySelector("input[type='file']");
        if (input instanceof HTMLInputElement) return input;
      }
      return null;
    };
    const armPickerGuard = (event: Event) => {
      const input = fileInputFrom(event);
      if (!input) return;
      pickerOpenRef.current = true;
      const isVideo =
        (input.accept || "").includes("video") ||
        (input.files?.[0]?.type || "").startsWith("video/");
      pickerGuardUntilRef.current = Date.now() + (isVideo ? 12000 : 1600);
    };
    const releasePickerGuard = (event: Event) => {
      if (!fileInputFrom(event)) return;
      window.setTimeout(() => {
        pickerOpenRef.current = false;
      }, 350);
    };
    const onWindowFocus = () => {
      window.setTimeout(() => {
        pickerOpenRef.current = false;
      }, 350);
    };
    document.addEventListener("click", armPickerGuard, true);
    document.addEventListener("change", releasePickerGuard, true);
    document.addEventListener("cancel", releasePickerGuard, true);
    window.addEventListener("focus", onWindowFocus);
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.classList.remove(LOCK_CLASS);
      document.documentElement.classList.remove(LOCK_CLASS);
      document.removeEventListener("click", armPickerGuard, true);
      document.removeEventListener("change", releasePickerGuard, true);
      document.removeEventListener("cancel", releasePickerGuard, true);
      window.removeEventListener("focus", onWindowFocus);
      window.removeEventListener("keydown", onKey);
    };
  }, [onClose, saving]);

  function requestClose() {
    if (saving) return;
    if (document.querySelector(".profile-photo-cropper")) return;
    if (Date.now() < pickerGuardUntilRef.current) return;
    onClose();
  }

  if (!mounted) return null;

  return createPortal(
    <div
      ref={setSheetNode}
      className={cn(
        "specialist-live-sheet",
        variant === "intro" && "specialist-live-sheet--intro"
      )}
      role="presentation"
    >
      <button
        type="button"
        className="specialist-live-sheet__backdrop"
        aria-label="Close editor"
        disabled={saving}
        onPointerDown={(event) => {
          event.currentTarget.dataset.sheetBackdropArmed = "true";
        }}
        onClick={(event) => {
          /* Ignore ghost clicks after the iOS photo picker closes. */
          if (event.currentTarget.dataset.sheetBackdropArmed !== "true") return;
          delete event.currentTarget.dataset.sheetBackdropArmed;
          const active = document.activeElement;
          const sheet = sheetRef.current;
          if (
            sheet &&
            (active instanceof HTMLInputElement ||
              active instanceof HTMLTextAreaElement) &&
            sheet.contains(active)
          ) {
            active.blur();
            return;
          }
          requestClose();
        }}
      />
      <div
        className={cn(
          "specialist-live-sheet__dialog",
          variant === "pricing" && "specialist-live-sheet__dialog--pricing",
          variant === "intro" && "specialist-live-sheet__dialog--intro"
        )}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <div className="specialist-live-sheet__head">
          <h2 id={titleId} className="specialist-live-sheet__title">
            {title}
          </h2>
          {subtitle ? (
            <p className="specialist-live-sheet__sub">{subtitle}</p>
          ) : variant === "photos" ? (
            <p className="specialist-live-sheet__sub">
              Tap to replace · Save when done
            </p>
          ) : variant === "pricing" ? (
            <p className="specialist-live-sheet__sub">
              Set how your pricing appears across your profile and marketplace.
            </p>
          ) : (
            <p className="specialist-live-sheet__sub">
              Changes publish to your live marketplace profile as soon as you
              save.
            </p>
          )}
        </div>
        <div className="specialist-live-sheet__body">{children}</div>
        <div className="specialist-live-sheet__actions">
          <div
            className={cn(
              "specialist-live-sheet__save-wrap",
              saveAttention &&
                !saving &&
                "specialist-live-sheet__save-wrap--attention"
            )}
          >
            <span className="specialist-live-sheet__save-glow" aria-hidden />
            <button
              type="button"
              className="smoac-control specialist-live-sheet__save"
              disabled={saving}
              onClick={onSave}
            >
              {saving
                ? variant === "intro"
                  ? "Saving…"
                  : "Publishing…"
                : saveLabel
                  ? saveLabel
                  : variant === "photos"
                    ? "Save"
                    : "Save changes — goes live"}
            </button>
          </div>
          <button
            type="button"
            className="smoac-control specialist-live-sheet__cancel"
            disabled={saving}
            onClick={requestClose}
          >
            Cancel
          </button>
        </div>
      </div>
      {saving ? (
        <div
          className="specialist-publishing-overlay"
          role="status"
          aria-live="polite"
          aria-busy="true"
          aria-label={
            variant === "intro"
              ? "Saving intro video"
              : variant === "photos"
                ? "Saving photos"
                : isLiveListing
                  ? "Posting live"
                  : "Saving your profile"
          }
        >
          <div className="specialist-publishing-overlay__panel">
            <SmoacSavingMark
              label={
                variant === "intro"
                  ? "Saving intro video"
                  : variant === "photos"
                    ? "Saving photos"
                    : isLiveListing
                      ? "Posting live"
                      : "Saving your profile"
              }
            />
          </div>
        </div>
      ) : null}
    </div>,
    document.body
  );
}

function LiveProfileChrome({
  status = "live",
  onOpenEdit,
  onSignOut,
}: {
  status?: "live" | "pending";
  onOpenEdit: () => void;
  onSignOut?: () => void;
}) {
  const isPending = status === "pending";
  return (
    <header
      className={cn(
        "specialist-live-chrome",
        isPending && "specialist-live-chrome--pending"
      )}
    >
      <span className="specialist-live-chrome__spacer" aria-hidden />
      <h1
        className={cn(
          "specialist-live-chrome__title",
          isPending && "specialist-live-chrome__title--pending"
        )}
      >
        <span
          className="specialist-live-chrome__title-cluster"
          data-tour={isPending ? undefined : "live-title"}
        >
          <span
            className={cn(
              "specialist-live-chrome__live-dot",
              isPending && "specialist-live-chrome__live-dot--pending"
            )}
            aria-hidden
          />
          {isPending ? "Under review" : "Live view"}
        </span>
      </h1>
      {isPending ? (
        onSignOut ? (
          <FastActivateButton
            className="smoac-control specialist-live-chrome__btn specialist-live-chrome__btn--signout"
            onActivate={onSignOut}
          >
            Sign out
          </FastActivateButton>
        ) : (
          <span className="specialist-live-chrome__spacer" aria-hidden />
        )
      ) : (
        <FastActivateButton
          className="smoac-control specialist-live-chrome__btn specialist-live-chrome__btn--edit"
          aria-label="Edit profile"
          data-tour="edit-profile"
          onActivate={onOpenEdit}
        >
          <MenuPencilIcon className="specialist-live-chrome__icon" />
        </FastActivateButton>
      )}
    </header>
  );
}

function EditProfilePageChrome({
  titleId,
  onBack,
}: {
  titleId: string;
  onBack: () => void;
}) {
  return (
    <header className="specialist-edit-profile-page__chrome">
      <FastActivateButton
        className="smoac-control specialist-edit-profile-page__back"
        aria-label="Back to live profile"
        onActivate={onBack}
      >
        <ChevronLeftIcon className="specialist-edit-profile-page__back-icon" />
      </FastActivateButton>
      <h1 id={titleId} className="specialist-edit-profile-page__title">
        Edit Profile
      </h1>
      <span className="specialist-edit-profile-page__spacer" aria-hidden />
    </header>
  );
}

/**
 * Specialist Profile tab — live marketplace view by default. Edit opens
 * from the live header. Inquiries is its own tab.
 */
export function SpecialistDashboardProfilePreview({
  trainer: trainerProp,
  editable = false,
  isPremium = false,
  isProPlus = false,
  isLivePublished = false,
  chromeStatus,
  reviewLocked = false,
  focusSection = null,
  onClearFocus,
  onUpgrade,
  onSignOut,
  onReplayWalkthrough,
  cityRanking = null,
  inquiryLeads = [],
  inquiriesLoading = false,
  inquirySenderUserId,
  initialConversationId = null,
  onOpenInquiryLead,
  onCloseInquiryThread,
  onHideInquiryLead,
  onMarkInquiryLeadsRead,
  onMarkInquiryLeadsUnread,
}: SpecialistDashboardProfilePreviewProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { showToast } = useToast();
  const editTitleId = useId();
  const {
    formDefaults,
    saveForm,
    trainerId,
    application,
    trainer: managedTrainer,
  } = useManagedSpecialistProfile();

  const listing = managedTrainer ?? trainerProp;
  const marketplaceTrainer = useTrainerWithOverrides(
    trainerId ?? listing.id
  );
  const listingPlan = parseMembershipPlan(listing.membershipPlan);
  const sessionPlan = isProPlus
    ? "platinum"
    : isPremium
      ? "premium"
      : "free";
  /* Session entitlement wins. Stale catalog Pro must not keep a Free account live. */
  const membershipPlan =
    sessionPlan === "free"
      ? "free"
      : sessionPlan === "platinum" || listingPlan === "platinum"
        ? "platinum"
        : "premium";
  const approvedListing = getApprovedSpecialistProfileById(
    trainerId ?? listing.id
  );
  const isLiveListing =
    isLivePublished || application?.profileStatus === "APPROVED";
  const isPendingListing =
    chromeStatus === "pending" ||
    application?.profileStatus === "PENDING_APPROVAL";
  const liveChromeStatus =
    chromeStatus ?? (isPendingListing ? "pending" : "live");
  const trainer = {
    ...listing,
    isPremium: membershipPlan !== "free",
    membershipPlan,
    social: overlayGoogleSocialIfMissing(
      listing.social,
      approvedListing?.social
    ),
    rating: listing.rating || approvedListing?.rating || 0,
    reviewCount: listing.reviewCount || approvedListing?.reviewCount || 0,
    reviewSources: listing.reviewSources ?? approvedListing?.reviewSources,
  } as Trainer;
  /* Live matches Marketplace for clients. */
  const liveSource = {
    ...((marketplaceTrainer ??
      (isLiveListing && approvedListing ? approvedListing : listing)) as Trainer),
    isPremium: membershipPlan !== "free",
    membershipPlan,
  } as Trainer;
  const liveTrainer = isLiveListing
    ? applyPublicMembershipVisibility(liveSource)
    : liveSource;
  const lockedPreviewIntro =
    membershipPlan === "free"
      ? resolveOwnerLiveLockedIntro(listing)
      : undefined;

  const [editing, setEditing] = useState<SectionId | null>(null);
  const [editBaseline, setEditBaseline] = useState<string | null>(null);
  const [draft, setDraft] = useState<SpecialistProfileEditForm | null>(null);
  const [saving, setSaving] = useState(false);
  const [secondLocationOpen, setSecondLocationOpen] = useState(false);
  const [highlightedRow, setHighlightedRow] = useState<string | null>(null);
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordBusy, setPasswordBusy] = useState(false);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [billingOpen, setBillingOpen] = useState(false);
  const [planOpen, setPlanOpen] = useState(false);
  // Opens the thread on the next paint before the URL catches up.
  const [pendingThreadId, setPendingThreadId] = useState<string | null>(null);
  const threadRestoreRef = useRef<string | null>(null);
  const urlConversationId = searchParams.get("c")?.trim() || "";
  const conversationParam = pendingThreadId || urlConversationId;
  const viewParam = pendingThreadId
    ? "inquiries"
    : searchParams.get("tab") === "clients"
      ? "inquiries"
      : searchParams.get("view")?.trim() || "";
  const urlMode = previewModeFromSearch(viewParam, conversationParam);
  // Button taps (Edit, Live, Inquiries) paint before the address updates.
  const [modeOverride, setModeOverride] = useState<ProfilePreviewMode | null>(
    null
  );
  const previewMode = reviewLocked
    ? urlMode === "inquiries" || modeOverride === "inquiries"
      ? "inquiries"
      : "live"
    : (modeOverride ?? urlMode);
  const [portalReady, setPortalReady] = useState(false);
  const canEdit = !reviewLocked && editable && Boolean(formDefaults && trainerId);
  const canEditLiveListing = Boolean(
    canEdit &&
      trainerId &&
      trainerMatchesPublicKey(liveTrainer, trainerId)
  );
  const showLiveChrome = canEdit || isPendingListing;

  useEffect(() => {
    setPortalReady(true);
  }, []);

  useEffect(() => {
    if (modeOverride != null && modeOverride === urlMode) {
      setModeOverride(null);
    }
  }, [modeOverride, urlMode]);

  useEffect(() => {
    if (!pendingThreadId) return;
    const onInquiries =
      searchParams.get("view") === "inquiries" ||
      searchParams.get("tab") === "clients";
    if (urlConversationId === pendingThreadId && onInquiries) {
      // Keep the thread claimed briefly so a late replace back to the live
      // profile is put back. A settled address is a finished open.
      const timer = window.setTimeout(() => {
        threadRestoreRef.current = null;
        setPendingThreadId(null);
      }, 800);
      return () => window.clearTimeout(timer);
    }
    // The tap landed. The address has not picked up the thread yet.
    if (onInquiries && !urlConversationId) return;
    if (threadRestoreRef.current === pendingThreadId) {
      setPendingThreadId(null);
      return;
    }
    // Another update replaced the thread address with the live profile.
    // Put the thread back once. A second leave (Profile tab) is intentional.
    threadRestoreRef.current = pendingThreadId;
    const next = new URLSearchParams(searchParams.toString());
    next.set("tab", "profile");
    next.set("view", "inquiries");
    next.set("c", pendingThreadId);
    router.replace(`${SPECIALIST_DASHBOARD_PATH}?${next.toString()}`, {
      scroll: false,
    });
  }, [pendingThreadId, urlConversationId, searchParams, router]);

  useEffect(() => {
    if (previewMode !== "edit") {
      setBillingOpen(false);
      setPlanOpen(false);
    }
  }, [previewMode]);

  useEffect(() => {
    if (previewMode !== "edit") return;
    document.body.classList.add(EDIT_PAGE_LOCK_CLASS);
    document.documentElement.classList.add(EDIT_PAGE_LOCK_CLASS);
    return () => {
      document.body.classList.remove(EDIT_PAGE_LOCK_CLASS);
      document.documentElement.classList.remove(EDIT_PAGE_LOCK_CLASS);
    };
  }, [previewMode]);

  useEffect(() => {
    if (!showLiveChrome || previewMode !== "live") return;
    document.body.classList.add(LIVE_PAGE_LOCK_CLASS);
    document.documentElement.classList.add(LIVE_PAGE_LOCK_CLASS);
    return () => {
      document.body.classList.remove(LIVE_PAGE_LOCK_CLASS);
      document.documentElement.classList.remove(LIVE_PAGE_LOCK_CLASS);
    };
  }, [showLiveChrome, previewMode]);

  function replacePreviewMode(next: ProfilePreviewMode) {
    if (reviewLocked && next !== "live" && next !== "inquiries") return;
    if (
      isPendingListing &&
      !reviewLocked &&
      next !== "live" &&
      next !== "edit"
    ) {
      return;
    }
    threadRestoreRef.current = null;
    setPendingThreadId(null);
    setModeOverride(next);
    if (next === "inquiries") {
      router.push(SPECIALIST_DASHBOARD_INQUIRIES_HREF, { scroll: false });
      return;
    }
    if (next === "edit") {
      router.push(SPECIALIST_DASHBOARD_EDIT_HREF, { scroll: false });
      return;
    }
    router.push(SPECIALIST_DASHBOARD_PROFILE_TAB_HREF, { scroll: false });
  }

  useEffect(() => {
    if (!canEdit) return;
    const target =
      focusSection || searchParams.get("focus") || searchParams.get("section");
    const mapped = mapTargetSectionToSectionId(target);
    if (!mapped) return;
    if (viewParam === "inquiries" || conversationParam) {
      if (focusSection) onClearFocus?.();
      return;
    }

    setHighlightedRow(mapped);

    if (viewParam !== "edit") {
      const params = new URLSearchParams(searchParams.toString());
      params.set("tab", "profile");
      params.set("view", "edit");
      router.replace(
        `${SPECIALIST_DASHBOARD_PATH}?${params.toString()}`,
        { scroll: false }
      );
    }

    const scrollTimer = window.setTimeout(() => {
      const el =
        document.getElementById(`ig-edit-row-${mapped}`) ||
        document.querySelector(`[data-edit-section="${mapped}"]`);
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "center" });
      }
    }, 120);

    const clearTimer = window.setTimeout(() => {
      setHighlightedRow(null);
      onClearFocus?.();
    }, 3500);

    return () => {
      window.clearTimeout(scrollTimer);
      window.clearTimeout(clearTimer);
    };
  }, [
    canEdit,
    focusSection,
    searchParams,
    onClearFocus,
    viewParam,
    conversationParam,
    router,
  ]);

  function openEditSection(id: IgEditRowId) {
    if (id === "plan" || id === "billing") {
      if (!isMonetizationEnabled()) return;
    }
    if (id === "plan") {
      setPlanOpen(true);
      return;
    }
    if (id === "billing") {
      setBillingOpen(true);
      return;
    }
    startEdit(id);
  }

  function startEdit(section: SectionId) {
    if (section === "videos") {
      startEdit("hero");
      return;
    }
    if (!canEdit || !formDefaults) return;
    if (section === "free-first-session" && !isPremium) {
      onUpgrade?.();
      return;
    }
    if (section === "intro-video" && !isPremium) {
      onUpgrade?.();
      return;
    }
    if (section === "transformations" && !isProPlus) {
      onUpgrade?.();
      return;
    }
    const next = cloneSpecialistProfileEditForm(formDefaults);
    if (section === "philosophy") {
      next.trainingStyle = formatCoachingStyleSelection(
        parseCoachingStyleSelection(next.trainingStyle)
      );
    }
    if (section === "profession") {
      next.profession =
        canonicalizeProfessionLabel(next.profession) ?? next.profession;
    }
    setEditing(section);
    setDraft(next);
    setEditBaseline(JSON.stringify(next));
    setSecondLocationOpen(false);
    setNewPassword("");
    setConfirmPassword("");
    setPasswordError(null);
  }

  function cancelEdit() {
    setEditing(null);
    setEditBaseline(null);
    setDraft(null);
    setSecondLocationOpen(false);
    setNewPassword("");
    setConfirmPassword("");
    setPasswordError(null);
  }

  function patch<K extends keyof SpecialistProfileEditForm>(
    key: K,
    value: SpecialistProfileEditForm[K]
  ) {
    setDraft((prev) => (prev ? { ...prev, [key]: value } : prev));
  }

  async function publish() {
    if (!draft || !formDefaults || !editing) return;
    setSaving(true);
    try {
      const payload = overlayProfileSectionDraft(formDefaults, draft, editing);
      const result = await saveForm(payload);
      if (result.ok) {
        showToast({
          type: "success",
          message: isLiveListing
            ? "Saved — changes are live on Marketplace."
            : "Saved — still under review (not public yet).",
        });
        cancelEdit();
        return;
      }
      showToast({
        type: "info",
        message: result.ok === false ? result.error : "Unable to save changes",
      });
    } finally {
      setSaving(false);
    }
  }

  async function handlePasswordReset() {
    setPasswordError(null);
    if (newPassword.length < MIN_PASSWORD_LENGTH) {
      setPasswordError(`Use at least ${MIN_PASSWORD_LENGTH} characters.`);
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError("Passwords do not match.");
      return;
    }
    setPasswordBusy(true);
    const result = await updatePassword(newPassword);
    setPasswordBusy(false);
    if (!result.ok) {
      setPasswordError(result.message);
      return;
    }
    setNewPassword("");
    setConfirmPassword("");
    showToast({ type: "success", message: "Password updated." });
  }

  const form = draft;
  const profileDirty =
    editBaseline != null &&
    draft != null &&
    JSON.stringify(draft) !== editBaseline;
  const selectedProfession = form
    ? canonicalizeProfessionLabel(form.profession)
    : null;

  const editSheet =
    editing && form ? (
      <LiveEditSheet
        title={SECTION_TITLES[editing]}
        saving={saving}
        isLiveListing={isLiveListing}
        onClose={cancelEdit}
        onSave={() => void publish()}
        saveAttention={profileDirty}
        subtitle={
          editing === "intro-video"
            ? "Show clients who you are."
            : editing === "contact"
              ? "Clients reach you through SMOAC. Your email stays off the public profile. Password is only for signing in."
              : undefined
        }
        saveLabel={editing === "intro-video" ? "Save intro video" : undefined}
        variant={
          editing === "intro-video"
            ? "intro"
            : editing === "hero" || editing === "avatar"
              ? "photos"
              : editing === "pricing"
                ? "pricing"
                : "default"
        }
      >
        {editing === "avatar" ? (
          <div className="specialist-dash-profile__fields">
            <ProfileMediaUploadField
              label="Profile photo"
              value={form.profilePhotoUrl}
              specialistId={trainerId ?? application?.id ?? trainer.id}
              onChange={(value) => patch("profilePhotoUrl", value)}
            />
          </div>
        ) : null}

        {editing === "hero" ? (
          <div className="specialist-dash-profile__fields">
            <SpecialistProfileMediaEditor
              coverImageUrl={form.coverImageUrl}
              photoNotes={form.photoNotes}
              slideshowFramesJson={form.slideshowFramesJson}
              headerMediaOrder={form.headerMediaOrder}
              videoNotes={form.videoNotes}
              videoPostersJson={form.videoPostersJson}
              isPremium={isPremium}
              isProPlus={isProPlus}
              specialistId={trainerId ?? application?.id ?? trainer.id}
              onUpgrade={onUpgrade}
              onChange={(next) => {
                setDraft((prev) => (prev ? { ...prev, ...next } : prev));
              }}
            />
          </div>
        ) : null}

        {editing === "intro-video" ? (
          <SpecialistIntroVideoEditor
            introVideoUrl={form.introVideoUrl}
            introVideoPosterJson={form.introVideoPosterJson}
            isPremium={isPremium}
            specialistId={trainerId ?? application?.id ?? trainer.id}
            showHeading={false}
            onUpgrade={onUpgrade}
            onChange={(next) => {
              setDraft((prev) => (prev ? { ...prev, ...next } : prev));
            }}
          />
        ) : null}

        {editing === "name" ? (
          <label className="login-field">
            <span className="login-field__label">Business name</span>
            <input
              className="login-field__input profile-edit-input"
              value={form.name}
              onChange={(e) => patch("name", e.target.value)}
            />
          </label>
        ) : null}

        {editing === "headline" ? (
          <label className="login-field">
            <span className="login-field__label">Headline</span>
            <input
              className="login-field__input profile-edit-input"
              value={form.title}
              onChange={(e) => patch("title", e.target.value)}
            />
          </label>
        ) : null}

        {editing === "profession" ? (
          <ProfileEditChipGroup
            label="Category"
            options={MAIN_PROFESSION_CATEGORIES}
            selected={selectedProfession ? [selectedProfession] : []}
            onChange={(next) => patch("profession", next[0] ?? "")}
            hint="Choose one of the eleven marketplace categories."
          />
        ) : null}

        {editing === "transformations" ? (
          <SpecialistTransformationsEditor
            transformationNotes={form.transformationNotes}
            isProPlus={isProPlus}
            specialistId={trainerId ?? application?.id ?? trainer.id}
            onUpgrade={onUpgrade}
            onChange={(transformationNotes) =>
              patch("transformationNotes", transformationNotes)
            }
          />
        ) : null}

        {editing === "bio" ? (
          <label className="login-field">
            <span className="login-field__label">Bio</span>
            <textarea
              className="login-field__input dashboard-edit-textarea profile-edit-input"
              rows={6}
              value={form.bio}
              onChange={(e) => patch("bio", e.target.value)}
              placeholder="Your story and approach"
            />
          </label>
        ) : null}

        {editing === "specialties" ? (
          <div>
            <p className="login-field__label">Specialties</p>
            <MarketplaceSpecialtyPicker
              selected={form.specialty}
              homepageSpecialties={form.homepageSpecialties}
              onChange={({ specialty, homepageSpecialties }) =>
                setDraft((prev) =>
                  prev ? { ...prev, specialty, homepageSpecialties } : prev
                )
              }
            />
          </div>
        ) : null}

        {editing === "philosophy" ? (
          <ProfileEditChipGroup
            label="Coaching style"
            options={COACHING_STYLE_OPTIONS}
            selected={parseCoachingStyleSelection(form.trainingStyle)}
            onChange={(next) =>
              patch("trainingStyle", formatCoachingStyleSelection(next))
            }
            multiple
            hint="Select every style that fits how you coach."
          />
        ) : null}

        {editing === "ideal-clients" ? (
          <SpecialistRightFitFields
            value={form.servicesOffered}
            onChange={(next) => patch("servicesOffered", next)}
          />
        ) : null}

        {editing === "faqs" ? (
          <SpecialistFaqFields
            value={form.faqAnswers}
            onChange={(next) => patch("faqAnswers", next)}
          />
        ) : null}

        {editing === "service-area" ? (
          <div className="specialist-dash-profile__fields specialist-dash-profile__fields--service-area">
            {(() => {
              const showAddress =
                form.serviceType === "in-person" || form.serviceType === "both";
              const secondary = secondaryWorkSpotFromForm(form);
              const showSecond =
                secondLocationOpen || hasWorkSpotContent(secondary);
              return (
                <>
                  <SpecialistWorkSpotFields
                    value={primaryWorkSpotFromForm(form)}
                    onChange={(spot) =>
                      setDraft((prev) =>
                        prev ? applyPrimaryWorkSpot(prev, spot) : prev
                      )
                    }
                    showAddress={showAddress}
                    heading="Primary facility"
                    headingHint={
                      showSecond
                        ? "Maps and search use this pin only"
                        : undefined
                    }
                    addressLabel="Exact primary facility address"
                  />
                  {showSecond ? (
                    <SpecialistWorkSpotFields
                      className="specialist-work-spot--secondary"
                      value={secondary}
                      onChange={(spot) =>
                        setDraft((prev) =>
                          prev ? applySecondaryWorkSpot(prev, spot) : prev
                        )
                      }
                      showAddress={showAddress}
                      heading="Secondary facility"
                      headingHint="Shows on your profile — not a second map pin"
                      addressLabel="Exact secondary facility address"
                      addressHint="Clients see this on your profile. Explore still uses your primary facility."
                      virtualHint="Virtual coaches don’t need a secondary facility address."
                      onRemove={() => {
                        setSecondLocationOpen(false);
                        setDraft((prev) =>
                          prev ? clearSecondaryWorkSpot(prev) : prev
                        );
                      }}
                    />
                  ) : showAddress ? (
                    <div className="specialist-service-area-add-wrap">
                      <button
                        type="button"
                        className="smoac-control specialist-service-area-add"
                        onClick={() => setSecondLocationOpen(true)}
                      >
                        + Add a secondary facility
                      </button>
                      <p className="specialist-service-area-add__hint">
                        Profile only — maps and search stay on your primary
                        facility.
                      </p>
                    </div>
                  ) : null}
                  <div className="specialist-service-area-shared">
                    <label className="login-field">
                      <span className="login-field__label">Session format</span>
                      <select
                        className="login-field__input dashboard-edit-select profile-edit-input"
                        value={form.serviceType}
                        onChange={(e) => {
                          const next = e.target.value as SpecialistServiceType;
                          if (next === "virtual") {
                            setDraft((prev) =>
                              prev
                                ? {
                                    ...prev,
                                    serviceType: next,
                                    workAddress: "",
                                    locationPrecision: "zip",
                                    workAddress2: "",
                                    locationPrecision2: "zip",
                                  }
                                : prev
                            );
                            return;
                          }
                          patch("serviceType", next);
                        }}
                      >
                        {SPECIALIST_SERVICE_TYPE_OPTIONS.map((option) => (
                          <option key={option.value} value={option.value}>
                            {option.label}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="login-field">
                      <span className="login-field__label">
                        Travel to clients
                      </span>
                      <select
                        className="login-field__input dashboard-edit-select profile-edit-input"
                        value={form.travelToClients}
                        onChange={(e) =>
                          patch(
                            "travelToClients",
                            parseTravelToClients(e.target.value)
                          )
                        }
                      >
                        <option value="">Select</option>
                        {TRAVEL_TO_CLIENTS_OPTIONS.map((option) => (
                          <option key={option.value} value={option.value}>
                            {option.label}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="login-field specialist-service-area-shared__areas">
                      <span className="login-field__label">
                        Additional areas
                      </span>
                      <input
                        className="login-field__input profile-edit-input"
                        value={form.serviceArea.join(", ")}
                        onChange={(e) =>
                          patch(
                            "serviceArea",
                            e.target.value
                              .split(",")
                              .map((item) => item.trim())
                              .filter(Boolean)
                          )
                        }
                      />
                    </label>
                  </div>
                </>
              );
            })()}
          </div>
        ) : null}

        {editing === "session-experience" ? (
          <SpecialistTrainingOptionsFields
            value={form.trainingOptions}
            onChange={(trainingOptions) =>
              patch("trainingOptions", trainingOptions)
            }
            hideLabel
          />
        ) : null}

        {editing === "credentials" ? (
          <div className="specialist-dash-profile__fields">
            {form.certifications.map((cert, index) => (
              <div
                key={`cert-${index}`}
                className="specialist-dash-profile__cert-row"
              >
                <input
                  className="login-field__input profile-edit-input"
                  placeholder="Credential"
                  value={cert.name}
                  onChange={(e) =>
                    patch(
                      "certifications",
                      form.certifications.map((c, i) =>
                        i === index ? { ...c, name: e.target.value } : c
                      )
                    )
                  }
                />
                <input
                  className="login-field__input profile-edit-input"
                  placeholder="Issuer"
                  value={cert.issuer}
                  onChange={(e) =>
                    patch(
                      "certifications",
                      form.certifications.map((c, i) =>
                        i === index ? { ...c, issuer: e.target.value } : c
                      )
                    )
                  }
                />
                {form.certifications.length > 1 ? (
                  <button
                    type="button"
                    className="dashboard-edit-remove"
                    onClick={() =>
                      patch(
                        "certifications",
                        form.certifications.filter((_, i) => i !== index)
                      )
                    }
                  >
                    Remove
                  </button>
                ) : null}
              </div>
            ))}
            <button
              type="button"
              className="dashboard-edit-add"
              onClick={() =>
                patch("certifications", [
                  ...form.certifications,
                  { ...EMPTY_CERTIFICATION },
                ])
              }
            >
              + Add credential
            </button>
          </div>
        ) : null}

        {editing === "social" ? (
          <div className="specialist-dash-profile__fields">
            <label className="login-field">
              <span className="login-field__label">Instagram</span>
              <input
                className="login-field__input profile-edit-input"
                value={form.instagram}
                onChange={(e) => patch("instagram", e.target.value)}
                placeholder="@yourhandle"
              />
            </label>
            <label className="login-field">
              <span className="login-field__label">TikTok</span>
              <input
                className="login-field__input profile-edit-input"
                value={form.tiktok}
                onChange={(e) => patch("tiktok", e.target.value)}
              />
            </label>
            <label className="login-field">
              <span className="login-field__label">Website</span>
              <input
                className="login-field__input profile-edit-input"
                value={form.website}
                onChange={(e) => patch("website", e.target.value)}
                placeholder="https://"
              />
            </label>
            <p className="wizard-field-hint">
              Google Reviews connect lives on your Pro Reviews card — not here.
            </p>
          </div>
        ) : null}

        {editing === "pricing" ? (
          <SpecialistPricingFields
            priceMin={form.pricePerSessionMin}
            priceMax={form.pricePerSessionMax}
            onRangeChange={(min, max) => {
              setDraft((prev) =>
                prev
                  ? {
                      ...prev,
                      pricePerSessionMin: min,
                      pricePerSessionMax: max,
                      pricePerSession: max,
                    }
                  : prev
              );
            }}
            offerings={form.pricingOfferings ?? []}
            onOfferingsChange={(pricingOfferings) =>
              patch("pricingOfferings", pricingOfferings)
            }
          />
        ) : null}

        {editing === "free-first-session" ? (
          <div className="specialist-dash-profile__fields">
            <p className="wizard-field-hint">
              Turn this on to appear in the marketplace {FREE_FIRST_SESSION_LABEL}{" "}
              slider. Pro and PRO+ only.
            </p>
            <div className="dashboard-edit-chip-grid" role="group" aria-label={FREE_FIRST_SESSION_LABEL}>
              <button
                type="button"
                className={
                  trainerOffersFreeFirstSession(form)
                    ? "dashboard-edit-chip dashboard-edit-chip--active"
                    : "dashboard-edit-chip"
                }
                aria-pressed={trainerOffersFreeFirstSession(form)}
                onClick={() => patch("offersFreeFirstSession", true)}
              >
                On
              </button>
              <button
                type="button"
                className={
                  !trainerOffersFreeFirstSession(form)
                    ? "dashboard-edit-chip dashboard-edit-chip--active"
                    : "dashboard-edit-chip"
                }
                aria-pressed={!trainerOffersFreeFirstSession(form)}
                onClick={() => patch("offersFreeFirstSession", false)}
              >
                Off
              </button>
            </div>
          </div>
        ) : null}

        {editing === "contact" ? (
          <div className="specialist-dash-profile__fields">
            <label className="login-field">
              <span className="login-field__label">Phone</span>
              <input
                className="login-field__input profile-edit-input"
                type="tel"
                autoComplete="tel"
                value={form.phone}
                onChange={(e) => patch("phone", e.target.value)}
              />
            </label>
            <label className="login-field">
              <span className="login-field__label">Email</span>
              <input
                className="login-field__input profile-edit-input"
                type="email"
                autoComplete="email"
                value={form.email}
                onChange={(e) => patch("email", e.target.value)}
              />
            </label>
            <div className="specialist-account-password">
              <p className="specialist-account-password__title">Reset password</p>
              <label className="login-field">
                <span className="login-field__label">New password</span>
                <PasswordInput
                  className="profile-edit-input"
                  value={newPassword}
                  onChange={(e) => {
                    setNewPassword(e.target.value);
                    setPasswordError(null);
                  }}
                  autoComplete="new-password"
                  placeholder={`At least ${MIN_PASSWORD_LENGTH} characters`}
                />
              </label>
              <label className="login-field">
                <span className="login-field__label">Confirm password</span>
                <PasswordInput
                  className="profile-edit-input"
                  value={confirmPassword}
                  onChange={(e) => {
                    setConfirmPassword(e.target.value);
                    setPasswordError(null);
                  }}
                  autoComplete="new-password"
                  placeholder="Re-enter password"
                />
              </label>
              {passwordError ? (
                <p className="specialist-account-password__error" role="alert">
                  {passwordError}
                </p>
              ) : null}
              <button
                type="button"
                className="smoac-control specialist-account-password__submit"
                disabled={passwordBusy || saving}
                onClick={() => void handlePasswordReset()}
              >
                {passwordBusy ? "Updating…" : "Reset password"}
              </button>
            </div>
          </div>
        ) : null}

        {editing === "gender" ? (
          <ProfileEditChipGroup
            label="Gender"
            options={GENDER_OPTIONS}
            selected={form.gender ? [form.gender] : []}
            onChange={(next) => patch("gender", parseGender(next[0] ?? ""))}
          />
        ) : null}

        {editing === "profile-style" ? (
          <div className="specialist-dash-profile__fields">
            <div>
              <p className="login-field__label">Ambience glow</p>
              <div
                className="profile-style-swatches"
                role="radiogroup"
                aria-label="Ambience glow"
              >
                {PROFILE_ACCENT_OPTIONS.map((option) => (
                  <button
                    key={option.id}
                    type="button"
                    role="radio"
                    aria-checked={form.profileAccent === option.id}
                    aria-label={option.label}
                    className={cn(
                      "smoac-control profile-style-swatch",
                      form.profileAccent === option.id &&
                        "profile-style-swatch--active"
                    )}
                    onClick={() =>
                      patch("profileAccent", option.id as ProfileAccentId)
                    }
                  >
                    <span
                      className="profile-style-swatch__dot"
                      style={{ background: option.swatch }}
                    />
                  </button>
                ))}
              </div>
            </div>
          </div>
        ) : null}
      </LiveEditSheet>
    ) : null;

  /* Owner edit — Instagram-style list (does not change public profile layout). */
  if (canEdit && formDefaults && previewMode === "edit") {
    const page = (
      <div
        className="specialist-edit-profile-page"
        role="dialog"
        aria-modal="true"
        aria-labelledby={editTitleId}
      >
        <EditProfilePageChrome
          titleId={editTitleId}
          onBack={() => replacePreviewMode("live")}
        />
        <div className="specialist-edit-profile-page__body">
          <div className="ig-profile-edit-wrap">
            <SpecialistIgStyleProfileEditor
              trainer={trainer}
              formDefaults={formDefaults}
              onEditSection={openEditSection}
              highlightedSection={highlightedRow}
              onUpgrade={onUpgrade}
              onSignOut={onSignOut}
              onReplayWalkthrough={onReplayWalkthrough}
              footer={
                <p className="ig-profile-edit__hint">
                  {isPendingListing
                    ? "Saves stay private. Clients won’t see this profile until it is publicly listed."
                    : "Changes go live on Marketplace when you save. Clients still see your normal SMOAC profile layout."}
                </p>
              }
            />
          </div>
        </div>
      </div>
    );

    return (
      <>
        {portalReady ? createPortal(page, document.body) : page}
        {editSheet}
        <SpecialistIgPlanSheet
          open={planOpen}
          onClose={() => setPlanOpen(false)}
        />
        <SpecialistIgBillingSheet
          open={billingOpen}
          onClose={() => setBillingOpen(false)}
        />
      </>
    );
  }

  if (previewMode === "inquiries") {
    return (
      <div
        id={LIVE_PROFILE_ANCHOR_ID}
        className="specialist-profile-mode specialist-profile-mode--inquiries"
      >
        {inquirySenderUserId ? (
          <SpecialistInquiriesInbox
            leads={inquiryLeads}
            loading={inquiriesLoading}
            senderUserId={inquirySenderUserId}
            onOpenLead={
              reviewLocked
                ? undefined
                : (lead) => {
                    threadRestoreRef.current = null;
                    setPendingThreadId(lead.id);
                    onOpenInquiryLead?.(lead);
                  }
            }
            initialConversationId={
              reviewLocked
                ? null
                : conversationParam || initialConversationId
            }
            onCloseThread={
              reviewLocked
                ? undefined
                : () => {
                    threadRestoreRef.current = null;
                    setPendingThreadId(null);
                    onCloseInquiryThread?.();
                  }
            }
            onHideLead={reviewLocked ? undefined : onHideInquiryLead}
            onMarkRead={reviewLocked ? undefined : onMarkInquiryLeadsRead}
            onMarkUnread={reviewLocked ? undefined : onMarkInquiryLeadsUnread}
            bodyOverlay={
              reviewLocked ? (
                <SpecialistReviewScrollOverlay
                  className="specialist-live-review-overlay--inquiries"
                  trainer={liveTrainer}
                />
              ) : null
            }
          />
        ) : (
          <p className="inquiry-inbox__status">Opening inquiries</p>
        )}
      </div>
    );
  }

  const selfPreviewNote = () => {
    showToast({
      type: "info",
      message: "Clients use this button to inquire — it isn’t editable.",
    });
  };
  const selfBookNote = () => {
    showToast({
      type: "info",
      message: "Clients use this button to book a consultation — it isn’t editable.",
    });
  };

  return (
    <>
    <div
      id={LIVE_PROFILE_ANCHOR_ID}
      className={cn(
        "specialist-profile-mode specialist-profile-mode--live",
        showLiveChrome && "specialist-live-page",
        reviewLocked && "specialist-live-page--review-lock"
      )}
    >
      {showLiveChrome ? (
        <>
          <LiveProfileChrome
            status={reviewLocked ? "pending" : liveChromeStatus}
            onOpenEdit={() => replacePreviewMode("edit")}
            onSignOut={onSignOut}
          />
          <div className="specialist-live-page__body">
            {reviewLocked ? (
              <SpecialistReviewScrollOverlay trainer={liveTrainer} />
            ) : null}
            {isPendingListing && !reviewLocked ? (
              <p className="specialist-live-pending-banner" role="status">
                {application?.profileStatus === "APPROVED"
                  ? "Private preview — this profile is not publicly listed yet."
                  : "Under review — this preview is private until your application is approved."}{" "}
                <button
                  type="button"
                  className="specialist-live-pending-banner__back"
                  onClick={() => router.push(SPECIALIST_DASHBOARD_PATH)}
                >
                  Back to dashboard
                </button>
              </p>
            ) : null}
            <TrainerProfileView
              trainer={liveTrainer}
              cityRanking={cityRanking}
              variant="specialist-live"
              lockedPreviewIntro={lockedPreviewIntro}
              onClaimFreeSession={reviewLocked ? undefined : selfPreviewNote}
              onInquire={reviewLocked ? () => undefined : selfPreviewNote}
              onBookConsultation={reviewLocked ? undefined : selfBookNote}
              onEditProfilePhoto={
                canEditLiveListing ? () => startEdit("avatar") : undefined
              }
              onAddIntroVideo={
                canEditLiveListing ? () => startEdit("intro-video") : undefined
              }
              onUpgrade={reviewLocked ? undefined : onUpgrade}
            />
          </div>
        </>
      ) : (
        <TrainerProfileView
          trainer={liveTrainer}
          cityRanking={cityRanking}
          variant="specialist-live"
          lockedPreviewIntro={lockedPreviewIntro}
          onClaimFreeSession={selfPreviewNote}
          onInquire={selfPreviewNote}
          onBookConsultation={selfBookNote}
          onEditProfilePhoto={
            canEditLiveListing ? () => startEdit("avatar") : undefined
          }
          onAddIntroVideo={
            canEditLiveListing ? () => startEdit("intro-video") : undefined
          }
          onUpgrade={onUpgrade}
        />
      )}
    </div>
    {editSheet}
  </>
  );
}
