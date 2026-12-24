"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { PULL_REFRESH_EVENT } from "@/lib/pull-to-refresh";
import {
  DEMO_SPECIALIST_ANALYTICS,
  DEMO_SPECIALIST_ID,
  DEMO_SPECIALIST_LEADS,
  DEV_SPECIALIST_DASHBOARD_ID,
} from "@/constants/specialist-dashboard-mock";
import { getDemoSpecialistDashboardData } from "@/data/dashboard-mock";
import { listPublicMarketplaceTrainers } from "@/lib/marketplace-public-catalog";
import { getSpecialistProfileAnalytics } from "@/lib/specialist-dashboard-analytics";
import {
  fetchSpecialistLiveAnalytics,
  mergeLiveSpecialistAnalytics,
} from "@/lib/specialist-live-analytics";
import { fetchSpecialistReviewAggregates } from "@/lib/reviews/specialist-reviews-client";
import { getLiveTrainerCityRanking } from "@/lib/smoac-rankings";
import { useAuthSession } from "@/hooks/useAuthSession";
import {
  getApprovedSpecialistProfilesHydratedServerSnapshot,
  getApprovedSpecialistProfilesHydratedSnapshot,
  getApprovedSpecialistProfilesServerSnapshot,
  getApprovedSpecialistProfilesSnapshot,
  subscribeApprovedSpecialistProfiles,
} from "@/lib/approved-specialist-profiles-store";
import { useManagedSpecialistProfile } from "@/hooks/useManagedSpecialistProfile";
import { useRequireAuth } from "@/hooks/useRequireAuth";
import { afterLogoutNavigation } from "@/lib/logout-with-toast";
import {
  isDemoSpecialistDashboard,
  profileStatusToLabel,
} from "@/lib/managed-specialist-profile";
import { buildProfileWelcomeTasks } from "@/lib/specialist-profile-welcome";
import {
  resolveSpecialistDashboardMode,
  type SpecialistDashboardMode,
} from "@/lib/specialist-dashboard-mode";
import { getSpecialistSubscriptionForSession } from "@/lib/specialist-dashboard-subscription";
import { isSpecialistPremium } from "@/lib/specialist-premium";
import {
  loadSpecialistInquiryLeads,
  markSpecialistInquiryRead,
} from "@/lib/inquiry/inquiry-inbox";
import {
  hideInquiryForViewer,
  persistInquiryMarkedUnread,
  subscribeInquiryInbox,
} from "@/lib/inquiry/inquiry-inbox-state";
import { listHiddenInquiryIds } from "@/lib/inquiry/inquiry-hidden-store";
import {
  isInquiryFlaggedUnread,
  unflagInquiryUnread,
} from "@/lib/inquiry/inquiry-unread-flag-store";
import { ensureSpecialistWelcomeInquiry } from "@/lib/inquiry/specialist-welcome-inquiry";
import type {
  SpecialistDashboardRanking,
  SpecialistLead,
} from "@/types/specialist-dashboard";
import type { SpecialistProfileAnalytics } from "@/types/specialist-analytics";

function resolveAnalyticsTrainerId(
  trainerId: string | null,
  useDemoData: boolean
): string {
  if (trainerId) {
    if (trainerId === DEV_SPECIALIST_DASHBOARD_ID) return DEV_SPECIALIST_DASHBOARD_ID;
    return trainerId;
  }
  return useDemoData ? DEMO_SPECIALIST_ID : "empty";
}

export function useSpecialistDashboard() {
  const { isReady, session } = useRequireAuth("specialist");
  const { signOut } = useAuthSession();
  const {
    trainerId,
    application,
    trainer: managedTrainer,
    formDefaults,
    profileCompletion,
    isHydrated,
  } = useManagedSpecialistProfile();

  const useDemoData = isDemoSpecialistDashboard(trainerId, session?.email);
  const pendingReview = application?.profileStatus === "PENDING_APPROVAL";
  const previewMockDashboard = useDemoData || pendingReview;
  const catalogSnapshot = useSyncExternalStore(
    subscribeApprovedSpecialistProfiles,
    getApprovedSpecialistProfilesSnapshot,
    getApprovedSpecialistProfilesServerSnapshot
  );
  const catalogHydrated = useSyncExternalStore(
    subscribeApprovedSpecialistProfiles,
    getApprovedSpecialistProfilesHydratedSnapshot,
    getApprovedSpecialistProfilesHydratedServerSnapshot
  );
  const catalogPublished = useDemoData
    ? true
    : Boolean(trainerId && catalogSnapshot[trainerId]);
  const catalogKnown = useDemoData || catalogHydrated;
  const demoData = getDemoSpecialistDashboardData(session);

  const [inquiryLeads, setInquiryLeads] = useState<SpecialistLead[]>([]);
  const [inquiriesReady, setInquiriesReady] = useState(false);
  const [welcomeSettled, setWelcomeSettled] = useState(false);
  const [liveRanking, setLiveRanking] =
    useState<SpecialistDashboardRanking | null>(null);
  const [smoacRating, setSmoacRating] = useState<number | null>(null);
  const [smoacReviewCount, setSmoacReviewCount] = useState(0);
  const [liveAnalytics, setLiveAnalytics] = useState<SpecialistProfileAnalytics | null>(
    null
  );
  const [refreshTick, setRefreshTick] = useState(0);

  useEffect(() => {
    const onRefresh = (event: Event) => {
      const surface = (event as CustomEvent<{ surface?: string }>).detail?.surface;
      if (surface !== "business" && surface !== "inquiries" && surface !== "live") {
        return;
      }
      setRefreshTick((tick) => tick + 1);
    };
    window.addEventListener(PULL_REFRESH_EVENT, onRefresh);
    return () => window.removeEventListener(PULL_REFRESH_EVENT, onRefresh);
  }, []);

  const data = useDemoData
    ? demoData
    : {
        trainer: managedTrainer,
        ranking: liveRanking,
        newLeads: [] as SpecialistLead[],
        subscription: getSpecialistSubscriptionForSession(session),
      };

  useEffect(() => {
    let cancelled = false;
    if (!trainerId || useDemoData || !managedTrainer) {
      if (!useDemoData) {
        setLiveRanking(null);
        setSmoacRating(null);
        setSmoacReviewCount(0);
      }
      return;
    }

    const city = managedTrainer.city.trim().toLowerCase();
    const catalog = listPublicMarketplaceTrainers({
      includeBrowserState: true,
      catalogMode: "live",
    });
    const peers =
      city.length > 0
        ? catalog.filter((t) => t.city.trim().toLowerCase() === city)
        : [managedTrainer];
    const pool = peers.length > 0 ? peers : [managedTrainer];

    void fetchSpecialistReviewAggregates(pool.map((t) => t.id)).then((map) => {
      if (cancelled) return;
      const live = getLiveTrainerCityRanking(managedTrainer, pool, map);
      setLiveRanking(
        live
          ? { rank: live.rank, listingTitle: live.listingTitle }
          : null
      );
      const self = map.get(trainerId);
      setSmoacRating(self?.avgRating ?? null);
      setSmoacReviewCount(self?.reviewCount ?? 0);
    });

    return () => {
      cancelled = true;
    };
  }, [trainerId, useDemoData, managedTrainer?.id, managedTrainer?.city, refreshTick]);

  useEffect(() => {
    let cancelled = false;
    if (!trainerId || useDemoData || pendingReview) {
      setLiveAnalytics(null);
      return;
    }

    void fetchSpecialistLiveAnalytics().then((counts) => {
      if (cancelled || !counts) return;
      const base = getSpecialistProfileAnalytics(trainerId, {
        profileCompletionPercent: profileCompletion,
        rankingPosition: liveRanking?.rank ?? null,
        useDemoMetrics: false,
      });
      setLiveAnalytics(mergeLiveSpecialistAnalytics(base, counts));
    });

    return () => {
      cancelled = true;
    };
  }, [
    trainerId,
    useDemoData,
    pendingReview,
    profileCompletion,
    liveRanking?.rank,
    refreshTick,
  ]);

  useEffect(() => {
    let cancelled = false;
    let generation = 0;
    if (!trainerId) return;

    function loadLeads() {
      const request = ++generation;
      void loadSpecialistInquiryLeads(trainerId)
        .then((leads) => {
          if (cancelled || request !== generation) return;
          setInquiryLeads(leads);
          setInquiriesReady(true);
        })
        .catch(() => {
          if (cancelled || request !== generation) return;
          setInquiriesReady(true);
        });
    }

    loadLeads();

    function onVisible() {
      if (document.visibilityState === "visible") loadLeads();
    }

    window.addEventListener("focus", loadLeads);
    document.addEventListener("visibilitychange", onVisible);
    /* Same-browser refresh signal after a new inquiry is written. */
    window.addEventListener("smoac:specialist-inquiry-notifications", loadLeads);
    window.addEventListener("smoac:inquiry-updated", loadLeads);
    const unsubscribe = subscribeInquiryInbox({
      column: "specialist_id",
      value: trainerId,
    });

    return () => {
      cancelled = true;
      unsubscribe();
      window.removeEventListener("focus", loadLeads);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener(
        "smoac:specialist-inquiry-notifications",
        loadLeads
      );
      window.removeEventListener("smoac:inquiry-updated", loadLeads);
    };
  }, [trainerId]);

  async function handleOpenInquiryLead(lead: SpecialistLead) {
    if (!trainerId || !lead.unread) return;
    await markSpecialistInquiryRead(trainerId, lead.id);
    setInquiryLeads((prev) =>
      prev.map((item) =>
        item.id === lead.id ? { ...item, unread: false } : item
      )
    );
  }

  async function handleHideInquiry(conversationId: string) {
    if (!trainerId || !conversationId) return;
    unflagInquiryUnread(trainerId, conversationId);
    setInquiryLeads((prev) => prev.filter((item) => item.id !== conversationId));
    await hideInquiryForViewer("specialist", trainerId, conversationId);
    if (typeof window !== "undefined") {
      window.dispatchEvent(new Event("smoac:inquiry-updated"));
    }
  }

  async function handleMarkInquiriesRead(conversationIds: string[]) {
    if (!trainerId) return;
    const ids = [...new Set(conversationIds.filter(Boolean))];
    if (ids.length === 0) return;
    await Promise.all(
      ids.map((conversationId) =>
        markSpecialistInquiryRead(trainerId, conversationId)
      )
    );
    setInquiryLeads((prev) =>
      prev.map((item) =>
        ids.includes(item.id) ? { ...item, unread: false } : item
      )
    );
  }

  async function handleMarkInquiriesUnread(conversationIds: string[]) {
    if (!trainerId) return;
    const ids = [...new Set(conversationIds.filter(Boolean))];
    if (ids.length === 0) return;
    await persistInquiryMarkedUnread("specialist", trainerId, ids);
    setInquiryLeads((prev) =>
      prev.map((item) =>
        ids.includes(item.id) ? { ...item, unread: true } : item
      )
    );
  }

  const trainer = managedTrainer ?? data.trainer;
  const analytics = pendingReview
    ? {
        ...DEMO_SPECIALIST_ANALYTICS,
        periodLabel: "Example · last 30 days",
        profileCompletionPercent: profileCompletion,
        rankingPosition: 12,
      }
    : liveAnalytics ??
      getSpecialistProfileAnalytics(
        resolveAnalyticsTrainerId(trainerId, useDemoData),
        {
          profileCompletionPercent: profileCompletion,
          rankingPosition: data.ranking?.rank ?? null,
          useDemoMetrics: useDemoData,
        }
      );

  const rankingRating = previewMockDashboard
    ? {
        rating: demoData.trainer?.rating ?? 5,
        reviewCount: demoData.trainer?.reviewCount ?? 93,
      }
    : { rating: smoacRating, reviewCount: smoacReviewCount };

  // Prefer legal/profile first name — never display/brand name ("Coach", studio name, etc.)
  const firstName =
    session?.firstName?.trim().split(/\s+/)[0] ||
    application?.fullName.trim().split(/\s+/)[0] ||
    session?.email?.split("@")[0] ||
    "Specialist";

  const profileStatusLabel = profileStatusToLabel(application?.profileStatus);
  const welcomeTasks = buildProfileWelcomeTasks(formDefaults);
  const welcomeAvatarUrl =
    formDefaults?.profilePhotoUrl?.trim() ||
    trainer?.image?.trim() ||
    application?.media.profilePhotoUrl?.trim() ||
    "";
  const welcomeDisplayName =
    formDefaults?.name?.trim() ||
    trainer?.name?.trim() ||
    application?.fullName?.trim() ||
    firstName;

  const isPremium = isSpecialistPremium(data.subscription);

  const dashboardMode: SpecialistDashboardMode = resolveSpecialistDashboardMode({
    sessionEmail: session?.email,
    trainerId,
    application,
    subscription: data.subscription,
  });

  useEffect(() => {
    if (!trainerId || !session?.userId) return;
    const canReceiveWelcome =
      dashboardMode === "approved-free" ||
      dashboardMode === "approved-premium" ||
      dashboardMode === "demo-premium";
    if (!canReceiveWelcome) return;

    let cancelled = false;
    setWelcomeSettled(false);
    void ensureSpecialistWelcomeInquiry({
      specialistId: trainerId,
      specialistName:
        managedTrainer?.name?.trim() ||
        application?.fullName?.trim() ||
        "Specialist",
      specialistUserId: session.userId,
      firstName:
        session.firstName?.trim() ||
        application?.fullName.trim().split(/\s+/)[0] ||
        "",
    })
      .then(async (result) => {
        if (cancelled) return;
        if (result.created) {
          const leads = await loadSpecialistInquiryLeads(trainerId);
          if (!cancelled) setInquiryLeads(leads);
        }
      })
      .finally(() => {
        if (!cancelled) setWelcomeSettled(true);
      });

    return () => {
      cancelled = true;
    };
  }, [
    trainerId,
    dashboardMode,
    session?.userId,
    session?.firstName,
    managedTrainer?.name,
    application?.fullName,
  ]);

  const welcomeEligible =
    dashboardMode === "approved-free" ||
    dashboardMode === "approved-premium" ||
    dashboardMode === "demo-premium";
  const inquiriesLoading = pendingReview
    ? false
    : (Boolean(trainerId) || !isHydrated) &&
      (!inquiriesReady || (isHydrated && welcomeEligible && !welcomeSettled));

  /* Prefer real inquiries; demo leads only when demo mode has nothing live. */
  const hiddenIds =
    isHydrated && trainerId
      ? new Set(listHiddenInquiryIds(trainerId))
      : new Set<string>();
  const mergedLeads = pendingReview
    ? DEMO_SPECIALIST_LEADS.slice()
    : (inquiryLeads.length > 0
        ? inquiryLeads
        : useDemoData
          ? data.newLeads
          : []
      )
        .filter((lead) => !hiddenIds.has(lead.id))
        .map((lead) =>
          trainerId && isInquiryFlaggedUnread(trainerId, lead.id)
            ? { ...lead, unread: true }
            : lead
        );

  async function handleSignOut() {
    await signOut();
    afterLogoutNavigation("/profile");
  }

  return {
    isReady,
    session,
    data: {
      ...data,
      newLeads: mergedLeads,
    },
    trainer,
    trainerId,
    application,
    formDefaults,
    catalogPublished,
    catalogKnown,
    welcomeTasks,
    welcomeAvatarUrl,
    welcomeDisplayName,
    profileStatusLabel,
    analytics,
    rankingRating,
    isPremium,
    dashboardMode,
    firstName,
    handleSignOut,
    handleOpenInquiryLead,
    handleHideInquiry,
    handleMarkInquiriesRead,
    handleMarkInquiriesUnread,
    isHydrated,
    inquiriesLoading,
    showSampleMetrics: previewMockDashboard,
  };
}
