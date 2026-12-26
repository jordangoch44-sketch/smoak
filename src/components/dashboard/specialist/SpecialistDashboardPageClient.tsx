"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  DashboardLoadingState,
  DashboardPageShell,
  BoostVisibilityModal,
  ManageBillingModal,
  PremiumTrialEndedModal,
  SpecialistProfileWelcomeModal,
  SmoacProUpgradeModal,
  DashboardSignOutConfirmModal,
} from "@/components/dashboard/shared";
import {
  BoostProfileCard,
  SubscriptionCard,
} from "@/components/dashboard/specialist/cards";
import { SpecialistOverviewBoard } from "@/components/dashboard/specialist/SpecialistOverviewBoard";
import { SpecialistActivationBoard } from "@/components/dashboard/specialist/SpecialistActivationBoard";
import { ProTrialLastChanceBanner } from "@/components/dashboard/specialist/ProTrialLastChanceBanner";
import { SpecialistDashboardProfilePreview } from "@/components/dashboard/specialist/SpecialistDashboardProfilePreview";
import { SpecialistFirstTour } from "@/components/dashboard/specialist/SpecialistFirstTour";
import { SpecialistLockedOverview } from "@/components/dashboard/specialist/SpecialistLockedOverview";
import { SpecialistReviewScrollOverlay } from "@/components/dashboard/specialist/SpecialistReviewScrollOverlay";
import { AuroraPageHeader } from "@/components/ui/AuroraPageHeader";
import { FastActivateButton } from "@/components/ui/FastActivateButton";
import { GlidePill, useGlidePillId } from "@/components/ui/GlidePill";
import { useSpecialistDashboard } from "@/hooks/useSpecialistDashboard";
import { DEMO_SPECIALIST_ID } from "@/constants/specialist-dashboard-mock";
import { getDemoSpecialistDashboardData } from "@/data/dashboard-mock";
import { getTrainerById } from "@/data/trainers";
import { resubmitSpecialistApplicationForReviewAsync } from "@/lib/admin-applications-service";
import { syncApprovedProfileFromApplicationAsync } from "@/lib/managed-specialist-profile";
import {
  profileMeetsPublicationMinimum,
  resolveSpecialistActivationPhase,
  scoreSavedProfile,
} from "@/lib/specialist-profile-strength";
import {
  SPECIALIST_DASHBOARD_INQUIRIES_HREF,
  SPECIALIST_DASHBOARD_OVERVIEW_HREF,
  SPECIALIST_DASHBOARD_PATH,
  SPECIALIST_DASHBOARD_PROFILE_TAB_HREF,
  SPECIALIST_DASHBOARD_WELCOME_HREF,
} from "@/lib/auth-routes";
import { SPECIALIST_ONBOARDING_RESUME_HREF } from "@/lib/join-flow";
import {
  growthProfileAccess,
  isMonetizationEnabled,
} from "@/lib/monetization";
import {
  canShowSpecialistGrowthAds,
  showsPremiumDashboard,
} from "@/lib/specialist-dashboard-mode";
import { resolveTrainerProfessionCategory } from "@/lib/profession-category";
import {
  SMOAC_FREE_PLAN_LABEL,
  formatProTrialBadgeLabel,
  isProPlusPlan,
  membershipBadgeToneForSession,
  showProTrialLastChance,
} from "@/lib/specialist-premium";
import {
  readAppBillingLaunch,
  withoutAppBillingLaunch,
} from "@/lib/billing-app-handoff";
import {
  membershipPlanLabel,
  type SmoacMembershipProduct,
} from "@/lib/stripe/products";
import { cn } from "@/lib/utils";
import {
  shouldShowSpecialistProfileWelcome,
  resolveProfileWelcomeMembership,
  PROFILE_WELCOME_AVATAR_TASK_ID,
  PROFILE_WELCOME_PHOTOS_TASK_ID,
} from "@/lib/specialist-profile-welcome";
import {
  SPECIALIST_TOUR_STEPS,
  isSampleSpecialistTourAccount,
  markSpecialistTourComplete,
  readSpecialistTourComplete,
  shouldOfferSpecialistTour,
  specialistTourSurfaceMatches,
  specialistTourTrialNote,
} from "@/lib/specialist-first-tour";

type FreeDashboardTab = "overview" | "profile";
type PremiumDashboardTab = "overview" | "profile";

/** Survives Strict Mode remounts; cleared on full reload so login can show it again. */
const welcomeOpenedThisRuntime = new Set<string>();
const welcomeDismissedThisRuntime = new Set<string>();
/** Checkout opened from the app. Don't cover it with the welcome or tour. */
let appBillingLaunchThisRuntime = false;

const FREE_TABS: ReadonlyArray<{ id: FreeDashboardTab; label: string }> = [
  { id: "overview", label: "Business" },
  { id: "profile", label: "Profile" },
];

const PREMIUM_TABS: ReadonlyArray<{ id: PremiumDashboardTab; label: string }> = [
  { id: "overview", label: "Business" },
  { id: "profile", label: "Profile" },
];

type SpecialistDashHeaderSurface = "overview" | "profile" | "status";

function dashboardSubtitle(
  mode: ReturnType<typeof useSpecialistDashboard>["dashboardMode"]
): string {
  if (mode === "rejected") {
    return "Update your application, then request another review.";
  }
  if (mode === "onboarding") {
    return "Finish your application to send it for review.";
  }
  if (mode === "pending") {
    return "Your application is under review.";
  }
  if (mode === "approved-free") {
    return "Your profile is live on Marketplace — deepen it anytime from Edit profile.";
  }
  return "Manage your profile, inquiries, and marketplace visibility.";
}

function parseFreeTab(
  value: string | null,
  openInquiries: boolean,
  openEdit = false
): FreeDashboardTab {
  if (openInquiries || openEdit) return "profile";
  return value === "overview" || value === "plan" ? "overview" : "profile";
}

function parsePremiumTab(
  value: string | null,
  openInquiries: boolean,
  openEdit = false
): PremiumDashboardTab {
  if (openInquiries || openEdit) return "profile";
  return value === "overview" ? "overview" : "profile";
}

function hrefForDashboardTab(tab: FreeDashboardTab | PremiumDashboardTab): string {
  if (tab === "profile") {
    return SPECIALIST_DASHBOARD_PROFILE_TAB_HREF;
  }
  return SPECIALIST_DASHBOARD_OVERVIEW_HREF;
}

export function SpecialistDashboardPageClient() {
  const router = useRouter();
  const freeTabsGlideId = useGlidePillId();
  const premiumTabsGlideId = useGlidePillId();
  const searchParams = useSearchParams();
  const tabParam = searchParams.get("tab");
  const conversationParam = searchParams.get("c")?.trim() || "";
  const inquiriesView = searchParams.get("view") === "inquiries";
  const editView = searchParams.get("view") === "edit";
  const openInquiries = Boolean(conversationParam) || inquiriesView;
  const welcomeParam = searchParams.get("welcome") === "1";
  const [tourPinned, setTourPinned] = useState(false);
  const tourForce = searchParams.get("tour") === "1" || tourPinned;
  const freeTab = parseFreeTab(tabParam, openInquiries, editView);
  const premiumTab = parsePremiumTab(tabParam, openInquiries, editView);
  const [trialEndedOpen, setTrialEndedOpen] = useState(false);
  const [welcomeOpen, setWelcomeOpen] = useState(false);
  const [tourOpen, setTourOpen] = useState(false);
  const [tourStep, setTourStep] = useState(0);
  const [upgradeOpen, setUpgradeOpen] = useState(false);
  const [upgradeSkipPick, setUpgradeSkipPick] = useState(false);
  const [upgradeProduct, setUpgradeProduct] = useState<
    SmoacMembershipProduct | undefined
  >(undefined);
  const [boostOpen, setBoostOpen] = useState(false);
  const [boostSeed, setBoostSeed] = useState<{
    days: number;
    dailyCents: number;
  } | null>(null);
  const [manageBillingOpen, setManageBillingOpen] = useState(false);
  const [signOutConfirmOpen, setSignOutConfirmOpen] = useState(false);
  const [focusSection, setFocusSection] = useState<string | null>(() => {
    return searchParams.get("focus") || searchParams.get("section");
  });
  const [requestReviewBusy, setRequestReviewBusy] = useState(false);
  const [requestReviewError, setRequestReviewError] = useState<string | null>(
    null
  );
  const [publishBusy, setPublishBusy] = useState(false);
  const [publishError, setPublishError] = useState<string | null>(null);

  const {
    isReady,
    session,
    data,
    trainer,
    application,
    formDefaults,
    catalogPublished,
    catalogKnown,
    welcomeTasks,
    welcomeAvatarUrl,
    welcomeDisplayName,
    profileStatusLabel,
    analytics,
    isPremium: sessionIsPremium,
    rankingRating,
    firstName,
    dashboardMode,
    handleSignOut,
    handleOpenInquiryLead,
    handleHideInquiry,
    handleMarkInquiriesRead,
    handleMarkInquiriesUnread,
    isHydrated,
    inquiriesLoading,
    showSampleMetrics,
  } = useSpecialistDashboard();

  useEffect(() => {
    if (searchParams.get("tab") !== "clients") return;
    router.replace(SPECIALIST_DASHBOARD_INQUIRIES_HREF, { scroll: false });
  }, [router, searchParams]);

  useEffect(() => {
    if (!isMonetizationEnabled()) return;
    if (appBillingLaunchThisRuntime || readAppBillingLaunch(searchParams)) return;
    if (session?.premiumTrialJustEnded) {
      setTrialEndedOpen(true);
    }
  }, [session?.premiumTrialJustEnded, searchParams]);

  useEffect(() => {
    if (!isMonetizationEnabled()) return;
    if (!isReady || !isHydrated) return;
    const launch = readAppBillingLaunch(searchParams);
    if (!launch) return;
    appBillingLaunchThisRuntime = true;
    if (session?.userId) welcomeDismissedThisRuntime.add(session.userId);

    if (launch.kind === "billing") {
      setManageBillingOpen(true);
    } else if (launch.kind === "upgrade") {
      setUpgradeProduct(launch.product);
      setUpgradeSkipPick(true);
      setUpgradeOpen(true);
    } else if (canShowSpecialistGrowthAds(dashboardMode)) {
      setBoostSeed({ days: launch.days, dailyCents: launch.dailyCents });
      setBoostOpen(true);
    }

    const next = withoutAppBillingLaunch(searchParams);
    const qs = next.toString();
    router.replace(
      qs ? `${SPECIALIST_DASHBOARD_PATH}?${qs}` : SPECIALIST_DASHBOARD_PATH,
      { scroll: false }
    );
  }, [isReady, isHydrated, searchParams, dashboardMode, session?.userId, router]);

  useEffect(() => {
    if (!isReady || !session || !isHydrated) return;
    if (appBillingLaunchThisRuntime) return;
    if (trialEndedOpen) return;
    if (
      shouldOfferSpecialistTour({
        email: session.email,
        userId: session.userId,
        dashboardMode,
        force: tourForce,
        openInquiries,
        completedOnAccount: session.specialistTourCompleted,
      })
    ) {
      return;
    }
    const userId = session.userId;
    if (userId && welcomeDismissedThisRuntime.has(userId)) {
      return;
    }
    const openedThisRuntime = Boolean(
      userId && welcomeOpenedThisRuntime.has(userId)
    );
    if (
      !openedThisRuntime &&
      !shouldShowSpecialistProfileWelcome({
        session,
        dashboardMode,
        openInquiries,
        force: welcomeParam,
      })
    ) {
      return;
    }
    if (userId) {
      welcomeOpenedThisRuntime.add(userId);
    }
    setWelcomeOpen(true);
  }, [
    isReady,
    session,
    isHydrated,
    trialEndedOpen,
    dashboardMode,
    openInquiries,
    welcomeParam,
    tourForce,
  ]);

  useEffect(() => {
    if (!session?.userId || !isSampleSpecialistTourAccount(session.email)) return;
    if (session.specialistTourCompleted) return;
    if (!readSpecialistTourComplete(session.userId)) return;
    markSpecialistTourComplete(session.userId);
  }, [session]);

  const tourWasOpenRef = useRef(false);
  const tourClosedRef = useRef(false);

  useEffect(() => {
    if (!isReady || !session || !isHydrated) return;
    if (appBillingLaunchThisRuntime) return;
    if (trialEndedOpen) return;
    if (tourClosedRef.current) {
      if (!tourForce) tourClosedRef.current = false;
      return;
    }
    const offer = shouldOfferSpecialistTour({
      email: session.email,
      userId: session.userId,
      dashboardMode,
      force: tourForce,
      openInquiries,
      completedOnAccount: session.specialistTourCompleted,
    });
    if (!offer) return;
    if (session.userId) welcomeDismissedThisRuntime.add(session.userId);
    setWelcomeOpen(false);
    setTourOpen(true);
  }, [
    isReady,
    session,
    isHydrated,
    trialEndedOpen,
    dashboardMode,
    openInquiries,
    tourForce,
  ]);

  useEffect(() => {
    if (tourOpen && !tourWasOpenRef.current) setTourStep(0);
    tourWasOpenRef.current = tourOpen;
  }, [tourOpen]);

  useEffect(() => {
    if (!tourOpen) return;
    if (
      searchParams.get("view") === "inquiries" ||
      searchParams.get("tab") === "clients" ||
      searchParams.get("c")?.trim()
    ) {
      return;
    }
    const step = SPECIALIST_TOUR_STEPS[tourStep];
    if (!step) return;
    const params = new URLSearchParams();
    if (step.surface === "overview") params.set("tab", "overview");
    else params.set("tab", "profile");
    if (tourForce) params.set("tour", "1");
    const href = `${SPECIALIST_DASHBOARD_PATH}?${params.toString()}`;
    const current = `${SPECIALIST_DASHBOARD_PATH}?${searchParams.toString()}`;
    if (
      current === href &&
      specialistTourSurfaceMatches(step.surface, searchParams)
    ) {
      return;
    }
    if (
      specialistTourSurfaceMatches(step.surface, searchParams) &&
      searchParams.get("welcome") !== "1" &&
      searchParams.get("tour") === (tourForce ? "1" : null) &&
      !searchParams.get("focus")
    ) {
      return;
    }
    router.replace(href, { scroll: false });
  }, [tourOpen, tourStep, tourForce, searchParams, router]);

  useEffect(() => {
    if (!welcomeOpen) return;
    if (
      searchParams.get("view") === "inquiries" ||
      searchParams.get("tab") === "clients" ||
      searchParams.get("c")?.trim()
    ) {
      return;
    }
    const onProfileTab =
      (showsPremiumDashboard(dashboardMode) && premiumTab === "profile") ||
      (dashboardMode === "approved-free" && freeTab === "profile");
    if (onProfileTab) return;
    router.replace(
      welcomeParam
        ? SPECIALIST_DASHBOARD_WELCOME_HREF
        : SPECIALIST_DASHBOARD_PROFILE_TAB_HREF,
      { scroll: false }
    );
  }, [
    welcomeOpen,
    dashboardMode,
    premiumTab,
    freeTab,
    welcomeParam,
    searchParams,
    router,
  ]);

  useEffect(() => {
    if (readAppBillingLaunch(searchParams)) return;
    const promo = searchParams.get("promo");
    if (promo === "pro") {
      openUpgrade();
    }
    if (promo === "boost" && canShowSpecialistGrowthAds(dashboardMode)) {
      setBoostOpen(true);
    }
  }, [searchParams, dashboardMode]);

  useEffect(() => {
    if (!isReady || !session || !isHydrated) return;
    if (dashboardMode !== "onboarding") return;
    router.replace(SPECIALIST_ONBOARDING_RESUME_HREF);
  }, [isReady, session, isHydrated, dashboardMode, router]);

  function replaceDashboardTab(tab: FreeDashboardTab | PremiumDashboardTab) {
    const nextHref = hrefForDashboardTab(tab);
    if (typeof window !== "undefined") {
      const current = `${window.location.pathname}${window.location.search}`;
      if (current === nextHref) return;
    }
    router.replace(nextHref, { scroll: false });
  }

  function replaceConversationParam(id: string | null) {
    const next = new URLSearchParams(searchParams.toString());
    next.set("tab", "profile");
    next.set("view", "inquiries");
    if (id) next.set("c", id);
    else next.delete("c");
    const qs = next.toString();
    router.replace(
      qs ? `${SPECIALIST_DASHBOARD_PATH}?${qs}` : SPECIALIST_DASHBOARD_INQUIRIES_HREF,
      { scroll: false }
    );
  }

  async function handlePublishProfile() {
    if (!application || application.profileStatus !== "APPROVED") return;
    setPublishBusy(true);
    setPublishError(null);
    try {
      const result = await syncApprovedProfileFromApplicationAsync(application);
      if (!result.ok) {
        setPublishError(result.message || "Unable to publish your profile.");
      }
    } finally {
      setPublishBusy(false);
    }
  }
  async function handleRequestReview() {
    if (!application?.id) return;
    setRequestReviewBusy(true);
    setRequestReviewError(null);
    try {
      const result = await resubmitSpecialistApplicationForReviewAsync(
        application.id
      );
      if (!result.ok) {
        setRequestReviewError(result.message);
      }
    } finally {
      setRequestReviewBusy(false);
    }
  }

  useEffect(() => {
    if (!isReady || !isHydrated) return;
    if (application?.profileStatus !== "APPROVED") return;
    if (!catalogKnown || catalogPublished) return;
    void syncApprovedProfileFromApplicationAsync(application);
  }, [isReady, isHydrated, application, catalogKnown, catalogPublished]);

  if (!isReady || !session) {
    return <DashboardLoadingState />;
  }

  if (!isHydrated) {
    return <DashboardLoadingState />;
  }

  if (dashboardMode === "onboarding") {
    return <DashboardLoadingState message="Opening your application" />;
  }

  const isLivePublished = profileStatusLabel === "Published";
  const statusTone =
    isLivePublished
      ? "active"
      : profileStatusLabel === "Needs changes"
        ? "rejected"
        : "pending";

  const profileStrength = scoreSavedProfile(formDefaults);
  const activationPhase = resolveSpecialistActivationPhase({
    profileStatus: application?.profileStatus,
    catalogPublished,
    catalogKnown,
  });
  const underReview = activationPhase === "under-review";
  const pendingOverview =
    underReview && (tabParam === "overview" || tabParam === "plan");
  const pendingInquiries = underReview && openInquiries;
  const showActivationBoard = activationPhase === "changes-requested";
  const activationEdit =
    showActivationBoard &&
    (editView ||
      Boolean(searchParams.get("focus") || searchParams.get("section")));
  const activationPreview =
    showActivationBoard &&
    searchParams.get("view") === "preview" &&
    !activationEdit;
  const canPublish =
    activationPhase === "approved-unpublished" &&
    formDefaults != null &&
    profileMeetsPublicationMinimum(formDefaults);

  const premiumDashboard =
    showsPremiumDashboard(dashboardMode) && !showActivationBoard;
  const hasProfilePreview = Boolean(application && trainer);
  const cityRanking =
    data.ranking && trainer
      ? {
          rank: data.ranking.rank,
          city: trainer.city,
          listingTitle: data.ranking.listingTitle,
        }
      : null;
  const showsInquiries =
    !showActivationBoard &&
    (underReview ||
      dashboardMode === "approved-free" ||
      dashboardMode === "approved-premium" ||
      dashboardMode === "demo-premium");

  const isFreeLive = dashboardMode === "approved-free" && !showActivationBoard;
  const onProTrial = Boolean(session.premiumTrialActive);
  const hadProTrial = Boolean(session.premiumTrialUsed);
  const profileAccess = growthProfileAccess({
    isPremium: sessionIsPremium,
    isProPlus: isProPlusPlan(session.membershipPlan),
  });
  const isPremium = profileAccess.isPremium;
  const isProPlus = profileAccess.isProPlus;
  const showLastChance = showProTrialLastChance(session);

  const freeOverview = isFreeLive && freeTab === "overview";
  const headerSurface: SpecialistDashHeaderSurface = showActivationBoard
    ? "status"
    : pendingOverview
      ? "overview"
      : underReview
        ? "status"
        : premiumDashboard
          ? premiumTab === "profile"
            ? "profile"
            : "overview"
          : isFreeLive
            ? freeTab === "profile"
              ? "profile"
              : "overview"
            : "status";

  const inquiryPreviewProps = showsInquiries
    ? underReview
      ? {
          inquiryLeads: data.newLeads,
          inquiriesLoading,
          inquirySenderUserId: session.userId,
        }
      : {
          inquiryLeads: data.newLeads,
          inquiriesLoading,
          inquirySenderUserId: session.userId,
          initialConversationId: conversationParam || null,
          onOpenInquiryLead: (lead: (typeof data.newLeads)[number]) => {
            void handleOpenInquiryLead(lead);
            replaceConversationParam(lead.id);
          },
          onCloseInquiryThread: () => replaceConversationParam(null),
          onHideInquiryLead: (id: string) => {
            void handleHideInquiry(id);
            if (conversationParam === id) replaceConversationParam(null);
          },
          onMarkInquiryLeadsRead: (ids: string[]) => {
            void handleMarkInquiriesRead(ids);
          },
          onMarkInquiryLeadsUnread: (ids: string[]) => {
            void handleMarkInquiriesUnread(ids);
          },
        }
    : {};

  function dismissProfileWelcome() {
    const userId = session?.userId;
    if (userId) {
      welcomeDismissedThisRuntime.add(userId);
    }
    setWelcomeOpen(false);
    if (!welcomeParam) return;
    const next = new URLSearchParams(searchParams.toString());
    next.delete("welcome");
    const qs = next.toString();
    router.replace(
      qs ? `${SPECIALIST_DASHBOARD_PATH}?${qs}` : SPECIALIST_DASHBOARD_PATH,
      { scroll: false }
    );
  }

  function showTourStep(index: number) {
    const next = Math.min(
      Math.max(index, 0),
      SPECIALIST_TOUR_STEPS.length - 1
    );
    setTourStep(next);
  }

  function closeSpecialistTour(
    action: "skip" | "browse" | "edit",
    sectionId?: string
  ) {
    const userId = session?.userId;
    if (userId) {
      markSpecialistTourComplete(userId);
      welcomeDismissedThisRuntime.add(userId);
    }
    tourClosedRef.current = true;
    setTourPinned(false);
    setTourOpen(false);
    setWelcomeOpen(false);
    const next = new URLSearchParams(searchParams.toString());
    next.delete("tour");
    next.delete("welcome");
    next.delete("c");
    next.delete("view");
    if (action === "edit") {
      const id = sectionId || welcomeTasks[0]?.id || "hero";
      setFocusSection(id);
      next.set("tab", "profile");
      next.set("focus", id);
    } else if (action === "browse") {
      setFocusSection(null);
      next.set("tab", "overview");
      next.delete("focus");
      next.delete("section");
    } else {
      next.delete("focus");
    }
    const qs = next.toString();
    router.replace(
      qs ? `${SPECIALIST_DASHBOARD_PATH}?${qs}` : SPECIALIST_DASHBOARD_PATH,
      { scroll: false }
    );
  }

  function replaySpecialistTour() {
    tourClosedRef.current = false;
    tourWasOpenRef.current = false;
    setTourPinned(true);
    setFocusSection(null);
    setTourStep(0);
    setWelcomeOpen(false);
    setTourOpen(true);
    router.replace(`${SPECIALIST_DASHBOARD_PROFILE_TAB_HREF}&tour=1`, {
      scroll: false,
    });
  }

  function openUpgrade(options?: {
    skipPick?: boolean;
    product?: SmoacMembershipProduct;
  }) {
    if (!isMonetizationEnabled()) return;
    setUpgradeProduct(options?.product);
    setUpgradeSkipPick(Boolean(options?.skipPick));
    setUpgradeOpen(true);
  }

  function closeUpgrade() {
    setUpgradeOpen(false);
    setUpgradeSkipPick(false);
    setUpgradeProduct(undefined);
  }

  function openWelcomeMembership(action: "join" | "upgrade" | "boost") {
    if (!isMonetizationEnabled()) return;
    dismissProfileWelcome();
    if (action === "boost") {
      setBoostOpen(true);
      return;
    }
    openUpgrade();
  }

  function startWelcomeWithSection(sectionId?: string) {
    setFocusSection(sectionId || "hero");
    dismissProfileWelcome();
  }

  function startWelcomeWithPhotos() {
    const photosTask = welcomeTasks.find(
      (task) =>
        task.id === PROFILE_WELCOME_AVATAR_TASK_ID ||
        task.id === PROFILE_WELCOME_PHOTOS_TASK_ID
    );
    startWelcomeWithSection(
      photosTask?.id ?? welcomeTasks[0]?.id ?? PROFILE_WELCOME_AVATAR_TASK_ID
    );
  }

  const liveDot = isLivePublished ? (
    <span
      className="dashboard-live-indicator"
      title="Live on Marketplace"
      aria-label="Live on Marketplace"
    >
      <span className="dashboard-live-indicator__dot" aria-hidden />
    </span>
  ) : null;

  const profilePlanLabel = onProTrial
    ? formatProTrialBadgeLabel(session.premiumTrialDaysRemaining)
    : isFreeLive
      ? SMOAC_FREE_PLAN_LABEL
      : isProPlus
        ? membershipPlanLabel("platinum")
        : isPremium
          ? membershipPlanLabel("premium")
          : "Specialist";

  const planBadgeTone = membershipBadgeToneForSession(session);

  /* Plan badge sits on Profile while billing is on. Overview ranges live on the chart. */
  const roleLabel =
    isMonetizationEnabled() && headerSurface === "profile"
      ? profilePlanLabel
      : undefined;

  const roleLabelTone = roleLabel ? planBadgeTone : "default";

  const headerCopy =
    headerSurface === "overview"
      ? {
          eyebrow: "Business",
          title: (
            <>
              Good to see you, {firstName}
              {liveDot}
            </>
          ),
          subtitle:
            "Visibility, profile visits, and the next thing worth finishing.",
        }
      : headerSurface === "profile"
        ? {
            eyebrow: "Profile",
            title: (
              <>
                Edit your profile
                {liveDot}
              </>
            ),
            subtitle:
              "Tap a row to update. Saves go live on Marketplace — your public layout stays the same for clients.",
          }
        : {
            eyebrow: "Specialist dashboard",
            title: (
              <>
                Good to see you, {firstName}
                {liveDot}
              </>
            ),
            subtitle: dashboardSubtitle(dashboardMode),
          };

  const demoPreview = underReview ? getDemoSpecialistDashboardData(session) : null;
  const demoTrainer = underReview ? getTrainerById(DEMO_SPECIALIST_ID) : undefined;
  const overviewTrainer =
    underReview && trainer && demoTrainer
      ? {
          ...trainer,
          rating: demoTrainer.rating,
          reviewCount: demoTrainer.reviewCount,
          reviews: demoTrainer.reviews,
          reviewSources: demoTrainer.reviewSources,
        }
      : trainer;
  const overviewRanking = underReview
    ? (demoPreview?.ranking ?? { rank: 12, listingTitle: trainer?.city || "Your city" })
    : (data.ranking ?? null);

  const overviewBoard = (premium: boolean) => (
    <SpecialistOverviewBoard
      analytics={analytics}
      isPremium={premium}
      ranking={overviewRanking}
      city={trainer?.city}
      trainer={overviewTrainer}
      smoacRating={rankingRating.rating}
      smoacReviewCount={rankingRating.reviewCount}
      sampleReputation={showSampleMetrics}
      live={!showSampleMetrics}
      profileStrength={formDefaults ? profileStrength : null}
      categoryLabel={
        overviewTrainer
          ? resolveTrainerProfessionCategory(overviewTrainer)
          : undefined
      }
      onOpenBoost={
        underReview || !isMonetizationEnabled()
          ? undefined
          : () => setBoostOpen(true)
      }
      onUpgrade={
        underReview || !isMonetizationEnabled()
          ? undefined
          : () => setUpgradeOpen(true)
      }
    />
  );

  return (
    <>
    <DashboardPageShell
      variant="specialist"
      eyebrow={headerCopy.eyebrow}
      title={headerCopy.title}
      subtitle={headerCopy.subtitle}
      roleLabel={roleLabel}
      roleLabelTone={roleLabelTone}
      headerClassName={`dashboard-page__header--${headerSurface}`}
      hideHeader={
        headerSurface === "profile" ||
        headerSurface === "overview" ||
        showActivationBoard || underReview
      }
      statusLabel={
        showActivationBoard || underReview || isLivePublished || freeOverview
          ? null
          : profileStatusLabel
      }
      statusTone={statusTone}
    >
      <div className="specialist-dash-layout">
        {headerSurface === "overview" && !pendingOverview ? (
          <AuroraPageHeader
            className="aurora-page-header--business"
            eyebrow="Business"
            title={
              <>
                <span className="aurora-page-header__title-text">
                  Good to see you, {firstName}
                </span>
                {liveDot}
              </>
            }
            subtitle={headerCopy.subtitle}
          />
        ) : null}
        {showLastChance &&
        headerSurface !== "profile" &&
        !freeOverview &&
        !showActivationBoard && !underReview ? (
          <ProTrialLastChanceBanner
            daysRemaining={session.premiumTrialDaysRemaining}
            onUpgrade={() => setUpgradeOpen(true)}
          />
        ) : null}

        {isFreeLive ? (
          <>
            {freeTab !== "profile" ? (
            <div
              className="specialist-dash-tabs"
              role="tablist"
              aria-label="Specialist dashboard sections"
            >
              {FREE_TABS.map((tab) => (
                <FastActivateButton
                  key={tab.id}
                  role="tab"
                  id={`specialist-dash-tab-${tab.id}`}
                  aria-selected={freeTab === tab.id}
                  aria-controls={`specialist-dash-panel-${tab.id}`}
                  className={cn(
                    "specialist-dash-tabs__btn",
                    freeTab === tab.id && "specialist-dash-tabs__btn--active"
                  )}
                  onActivate={() => replaceDashboardTab(tab.id)}
                >
                  {freeTab === tab.id ? (
                    <GlidePill
                      groupId={freeTabsGlideId}
                      className="specialist-dash-tabs__pill"
                    />
                  ) : null}
                  <span className="specialist-dash-tabs__label">
                    {tab.label}
                  </span>
                </FastActivateButton>
              ))}
            </div>
            ) : null}

            <div className="specialist-dash-panels">
              {freeTab === "overview" ? (
                <div
                  id="specialist-dash-panel-overview"
                  role="tabpanel"
                  aria-labelledby="specialist-dash-tab-overview"
                  className="specialist-dash-panel"
                >
                  <SpecialistLockedOverview
                    restoreTrial={hadProTrial}
                    holdUnlock={upgradeOpen}
                    onUnlock={() => {
                      setTrialEndedOpen(false);
                      openUpgrade({ skipPick: true });
                    }}
                  >
                    {overviewBoard(true)}
                  </SpecialistLockedOverview>
                </div>
              ) : null}

              {freeTab === "profile" ? (
                <div
                  id="specialist-dash-panel-profile"
                  role="tabpanel"
                  aria-labelledby="specialist-dash-tab-profile"
                  className="specialist-dash-panel"
                >
                  {hasProfilePreview ? (
                    <SpecialistDashboardProfilePreview
                      trainer={trainer!}
                      editable
                      isPremium={isPremium}
                      isProPlus={isProPlus}
                      isLivePublished={isLivePublished}
                      cityRanking={cityRanking}
                      focusSection={focusSection}
                      onClearFocus={() => setFocusSection(null)}
                      onUpgrade={() => setUpgradeOpen(true)}
                      onSignOut={() => setSignOutConfirmOpen(true)}
                      onReplayWalkthrough={replaySpecialistTour}
                      {...inquiryPreviewProps}
                    />
                  ) : (
                    <p className="specialist-dash-notice__text">
                      Your profile preview will appear here once it finishes
                      loading. Pull to refresh, or open the full editor.
                    </p>
                  )}

                  {editView && isMonetizationEnabled() ? (
                    <BoostProfileCard onOpenBoost={() => setBoostOpen(true)} />
                  ) : null}
                </div>
              ) : null}
            </div>
          </>
        ) : null}

        {underReview ? (
          pendingInquiries && hasProfilePreview ? (
            <SpecialistDashboardProfilePreview
              trainer={trainer!}
              editable={false}
              isPremium={isPremium}
              isProPlus={isProPlus}
              isLivePublished={false}
              chromeStatus="pending"
              reviewLocked
              cityRanking={cityRanking}
              onSignOut={() => setSignOutConfirmOpen(true)}
              {...inquiryPreviewProps}
            />
          ) : pendingOverview ? (
            <div className="specialist-review-lock">
              <SpecialistReviewScrollOverlay
                className="specialist-live-review-overlay--page"
                portal
                trainer={trainer}
              />
              <AuroraPageHeader
                className="aurora-page-header--business"
                eyebrow="Business"
                title={
                  <>
                    <span className="aurora-page-header__title-text">
                      Good to see you, {firstName}
                    </span>
                    {liveDot}
                  </>
                }
                subtitle={headerCopy.subtitle}
              />
              <div className="specialist-review-lock__stage">
                {overviewBoard(true)}
              </div>
            </div>
          ) : hasProfilePreview ? (
            <SpecialistDashboardProfilePreview
              trainer={trainer!}
              editable={false}
              isPremium={isPremium}
              isProPlus={isProPlus}
              isLivePublished={false}
              chromeStatus="pending"
              reviewLocked
              cityRanking={cityRanking}
              onSignOut={() => setSignOutConfirmOpen(true)}
            />
          ) : (
            <p className="specialist-dash-notice__text">
              Your application is still saving. Pull to refresh if this stays here.
            </p>
          )
        ) : null}

        {showActivationBoard && activationPhase ? (
          activationEdit && hasProfilePreview ? (
            <SpecialistDashboardProfilePreview
              trainer={trainer!}
              editable
              isPremium={isPremium}
              isProPlus={isProPlus}
              isLivePublished={false}
              chromeStatus="pending"
              cityRanking={cityRanking}
              focusSection={focusSection}
              onClearFocus={() => setFocusSection(null)}
              onUpgrade={() => setUpgradeOpen(true)}
              onSignOut={() => setSignOutConfirmOpen(true)}
            />
          ) : activationPreview && hasProfilePreview ? (
            <SpecialistDashboardProfilePreview
              trainer={trainer!}
              editable={false}
              isPremium={isPremium}
              isProPlus={isProPlus}
              isLivePublished={false}
              chromeStatus="pending"
              cityRanking={cityRanking}
              onSignOut={() => setSignOutConfirmOpen(true)}
            />
          ) : hasProfilePreview || application ? (
            <SpecialistActivationBoard
              phase={activationPhase}
              strength={profileStrength}
              rejectionReason={application?.rejectionReason}
              canPublish={canPublish}
              publishBusy={publishBusy}
              publishError={publishError}
              onPublish={() => void handlePublishProfile()}
              onRequestReview={
                activationPhase === "changes-requested"
                  ? () => void handleRequestReview()
                  : undefined
              }
              requestReviewBusy={requestReviewBusy}
              requestReviewError={requestReviewError}
            />
          ) : (
            <p className="specialist-dash-notice__text">
              Your application is still saving. Pull to refresh if this stays here.
            </p>
          )
        ) : null}

        {premiumDashboard ? (
          <>
            {premiumTab !== "profile" ? (
            <div
              className="specialist-dash-tabs"
              role="tablist"
              aria-label="Specialist dashboard sections"
            >
              {PREMIUM_TABS.map((tab) => (
                <FastActivateButton
                  key={tab.id}
                  role="tab"
                  id={`specialist-dash-tab-premium-${tab.id}`}
                  aria-selected={premiumTab === tab.id}
                  aria-controls={`specialist-dash-panel-premium-${tab.id}`}
                  className={cn(
                    "specialist-dash-tabs__btn",
                    premiumTab === tab.id && "specialist-dash-tabs__btn--active"
                  )}
                  onActivate={() => replaceDashboardTab(tab.id)}
                >
                  {premiumTab === tab.id ? (
                    <GlidePill
                      groupId={premiumTabsGlideId}
                      className="specialist-dash-tabs__pill"
                    />
                  ) : null}
                  <span className="specialist-dash-tabs__label">
                    {tab.label}
                  </span>
                </FastActivateButton>
              ))}
            </div>
            ) : null}

            <div className="specialist-dash-panels">
              {premiumTab === "overview" ? (
                <div
                  id="specialist-dash-panel-premium-overview"
                  role="tabpanel"
                  aria-labelledby="specialist-dash-tab-premium-overview"
                  className="specialist-dash-panel"
                >
                  {overviewBoard(isPremium)}
                </div>
              ) : null}

              {premiumTab === "profile" ? (
                <div
                  id="specialist-dash-panel-premium-profile"
                  role="tabpanel"
                  aria-labelledby="specialist-dash-tab-premium-profile"
                  className="specialist-dash-panel"
                >
                  {hasProfilePreview ? (
                    <SpecialistDashboardProfilePreview
                      trainer={trainer!}
                      editable
                      isPremium={isPremium}
                      isProPlus={isProPlus}
                      isLivePublished={isLivePublished}
                      cityRanking={cityRanking}
                      focusSection={focusSection}
                      onClearFocus={() => setFocusSection(null)}
                      onUpgrade={() => setUpgradeOpen(true)}
                      onSignOut={() => setSignOutConfirmOpen(true)}
                      onReplayWalkthrough={replaySpecialistTour}
                      {...inquiryPreviewProps}
                    />
                  ) : (
                    <p className="specialist-dash-notice__text">
                      Your profile preview will appear here once it finishes
                      loading. Pull to refresh, or open the full editor.
                    </p>
                  )}

                  {editView && isMonetizationEnabled() ? (
                    <>
                      <BoostProfileCard onOpenBoost={() => setBoostOpen(true)} />

                      <div className="specialist-dash-panel__footer-card">
                        <SubscriptionCard
                          subscription={data.subscription}
                          onOpenBoost={() => setBoostOpen(true)}
                        />
                      </div>
                    </>
                  ) : null}
                </div>
              ) : null}
            </div>
          </>
        ) : null}
      </div>
    </DashboardPageShell>
    <PremiumTrialEndedModal
      open={trialEndedOpen}
      onClose={() => setTrialEndedOpen(false)}
    />
    <SpecialistProfileWelcomeModal
      open={welcomeOpen && !trialEndedOpen && !tourOpen}
      tasks={welcomeTasks}
      avatarUrl={welcomeAvatarUrl}
      specialistName={welcomeDisplayName}
      firstName={firstName}
      membership={resolveProfileWelcomeMembership(session)}
      onClose={dismissProfileWelcome}
      onStartWithPhotos={startWelcomeWithPhotos}
      onSelectTask={startWelcomeWithSection}
      onGetMembership={() => openWelcomeMembership("join")}
      onUpgrade={() => openWelcomeMembership("upgrade")}
      onBoost={() => openWelcomeMembership("boost")}
    />
    <SpecialistFirstTour
      open={tourOpen && !trialEndedOpen}
      stepIndex={tourStep}
      tasks={welcomeTasks}
      trialNote={specialistTourTrialNote(session)}
      onBack={() => showTourStep(tourStep - 1)}
      onNext={() => showTourStep(tourStep + 1)}
      onSkip={() => closeSpecialistTour("skip")}
      onBrowse={() => closeSpecialistTour("browse")}
      onFinish={(sectionId) => closeSpecialistTour("edit", sectionId)}
    />
    <SmoacProUpgradeModal
      open={upgradeOpen}
      skipPick={upgradeSkipPick}
      product={upgradeProduct}
      onClose={closeUpgrade}
    />
    <BoostVisibilityModal
      open={boostOpen}
      resume={boostSeed}
      onClose={() => {
        setBoostOpen(false);
        setBoostSeed(null);
      }}
    />
    <ManageBillingModal
      open={manageBillingOpen}
      onClose={() => setManageBillingOpen(false)}
    />
    <DashboardSignOutConfirmModal
      open={signOutConfirmOpen}
      onClose={() => setSignOutConfirmOpen(false)}
      onConfirm={() => {
        setSignOutConfirmOpen(false);
        handleSignOut();
      }}
    />
    </>
  );
}

