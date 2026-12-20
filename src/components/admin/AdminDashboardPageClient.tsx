"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { DashboardLoadingState } from "@/components/dashboard";
import { SmoacLoader } from "@/components/brand/SmoacLoader";
import {
  AdminSectionNav,
  type AdminSectionId,
} from "@/components/admin/AdminSectionNav";
import { AdminJarvisFloatingWidget } from "@/components/admin/AdminJarvisFloatingWidget";
import { AdminExecutiveRevenueSnapshot } from "@/components/admin/AdminExecutiveRevenueSnapshot";
import { AdminApplicationsPanel } from "@/components/admin/panels/AdminApplicationsPanel";
import { AdminClientsPanel } from "@/components/admin/panels/AdminClientsPanel";
import { AdminReportsPanel } from "@/components/admin/panels/AdminReportsPanel";
import { AdminOwnerRevenuePanel } from "@/components/admin/panels/AdminOwnerRevenuePanel";
import { AdminSettingsPanel } from "@/components/admin/panels/AdminSettingsPanel";
import { AdminSpecialistsPanel } from "@/components/admin/panels/AdminSpecialistsPanel";
import { AdminTeamPanel } from "@/components/admin/panels/AdminTeamPanel";
import { AdminEmailPanel } from "@/components/admin/email/AdminEmailPanel";
import { AdminOutreachPanel } from "@/components/admin/outreach/AdminOutreachPanel";
import { useAdminDashboard } from "@/hooks/useAdminDashboard";
import { useAdminPermissions } from "@/hooks/useAdminPermissions";
import {
  useAdminSectionAttentionItemIds,
  useAdminSectionBadgeCounts,
} from "@/hooks/useAdminSectionBadgeCounts";
import { getAdminOwnerRevenueDashboard } from "@/lib/admin-specialist-billing-service";
import { markAdminSectionBadgeSeen } from "@/lib/admin-section-badge-seen-store";
import { useInternalAuthSession } from "@/hooks/useInternalAuthSession";
import { buildInternalLoginHref } from "@/lib/internal-routes";
import type { AdminApplicationMutationResult } from "@/lib/admin-applications-service";
import type { AdminNotifiableSectionId } from "@/types/admin-notifications";
import type { SpecialistApplication } from "@/types/specialist-application";
import type { AdminSpecialistVisibility } from "@/types/admin";
import type { AdminPlatformPulse } from "@/types/admin-platform-pulse";
import { SmoacWordmark } from "@/components/brand/SmoacWordmark";

function getInitials(name: string): string {
  if (!name || !name.trim()) return "JG";
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

const ADMIN_REFRESH_OVERLAY_MS = 900;
const ADMIN_REFRESH_TIMEOUT_MS = 15_000;

function isNotifiableAdminSection(
  id: AdminSectionId
): id is AdminNotifiableSectionId {
  return (
    id === "applications" ||
    id === "specialists" ||
    id === "clients" ||
    id === "revenue"
  );
}

export function AdminDashboardPageClient() {
  const router = useRouter();
  const { signOut } = useInternalAuthSession();
  const {
    isReady,
    session,
    specialists,
    applications,
    clientApplications,
    approveApplication,
    rejectApplication,
    archiveApplication,
    activateFromApplication,
    activateApplicationWithEdits,
    saveApplicationEdits,
    approveClientApplication,
    rejectClientApplication,
    archiveClientApplication,
    saveClientApplicationEdits,
    setSpecialistVisibility,
    setSpecialistFlag,
    setSpecialistProtected,
    setSpecialistAccountKind,
    updateSpecialistBasics,
    refreshRemoteData,
  } = useAdminDashboard();
  const access = useAdminPermissions(session);

  const [pulse, setPulse] = useState<AdminPlatformPulse | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [contentRefreshKey, setContentRefreshKey] = useState(0);
  const refreshLock = useRef(false);

  const specialistKey = useMemo(
    () =>
      specialists
        .map(
          (row) =>
            `${row.id}:${row.isPremium}:${row.featured}:${row.sponsored}:${row.topRanked}:${row.visibility}`
        )
        .join("|"),
    [specialists]
  );

  const loadPulse = useCallback(async (isCancelled?: () => boolean) => {
    try {
      const res = await fetch("/api/admin/platform-pulse", {
        credentials: "include",
      });
      const body = (await res.json()) as {
        ok?: boolean;
        pulse?: AdminPlatformPulse;
      };
      if (isCancelled?.()) return;
      if (!body?.ok || !body.pulse) {
        setPulse(null);
        return;
      }
      setPulse(body.pulse);
    } catch {
      if (!isCancelled?.()) setPulse(null);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    void loadPulse(() => cancelled);
    return () => {
      cancelled = true;
    };
  }, [loadPulse, specialistKey]);

  const handleRefresh = useCallback(async () => {
    if (refreshLock.current) return;
    refreshLock.current = true;
    setRefreshing(true);
    const started = Date.now();
    try {
      await Promise.race([
        Promise.all([loadPulse(), refreshRemoteData()]),
        new Promise<void>((resolve) => {
          window.setTimeout(resolve, ADMIN_REFRESH_TIMEOUT_MS);
        }),
      ]);
      setContentRefreshKey((key) => key + 1);
    } finally {
      const remaining = ADMIN_REFRESH_OVERLAY_MS - (Date.now() - started);
      if (remaining > 0) {
        await new Promise((resolve) => {
          window.setTimeout(resolve, remaining);
        });
      }
      refreshLock.current = false;
      setRefreshing(false);
    }
  }, [loadPulse, refreshRemoteData]);

  const billingById = useMemo(() => {
    if (!access?.isOwnerAdmin) return undefined;
    const dashboard = getAdminOwnerRevenueDashboard(
      specialists.map((row) => ({
        id: row.id,
        name: row.name,
        isPremium: row.isPremium,
        featured: row.featured,
        membershipPlan: row.membershipPlan,
        premiumTrialActive: row.premiumTrialActive,
      }))
    );
    return new Map(
      dashboard.specialistBilling.map((record) => [record.specialistId, record])
    );
  }, [access?.isOwnerAdmin, specialists]);

  const [activeSection, setActiveSection] = useState<AdminSectionId>("overview");
  const allApplications = applications;

  const sectionBadgeCounts = useAdminSectionBadgeCounts({
    applications,
    clientApplications,
    specialists,
    billingById,
    isOwnerAdmin: access?.isOwnerAdmin ?? false,
  });

  const attentionItemIds = useAdminSectionAttentionItemIds({
    applications,
    clientApplications,
    specialists,
    billingById,
    isOwnerAdmin: access?.isOwnerAdmin ?? false,
  });

  const resolvedSection: AdminSectionId =
    access && !access.allowedSectionIds.includes(activeSection)
      ? access.defaultSection
      : activeSection;

  /* Opening a tab clears its badge until new attention items appear */
  useEffect(() => {
    if (!isNotifiableAdminSection(resolvedSection)) return;
    markAdminSectionBadgeSeen(
      resolvedSection,
      attentionItemIds[resolvedSection]
    );
  }, [resolvedSection, attentionItemIds]);

  if (!isReady || !session || !access) {
    return <DashboardLoadingState message="Loading admin dashboard" />;
  }

  const { permissions, roleLabel, allowedSectionIds, isOwnerAdmin } = access;
  const adminDisplayName = isOwnerAdmin
    ? "Jordan Gochenour"
    : session.displayName ?? session.email.split("@")[0] ?? "Admin";

  function handleSignOut() {
    signOut();
    router.push(buildInternalLoginHref());
  }

  async function handleSaveApplication(
    app: SpecialistApplication
  ): Promise<AdminApplicationMutationResult> {
    if (!permissions.canApproveApplications) {
      return { ok: false, message: "Missing permission to edit applications." };
    }
    return saveApplicationEdits(app);
  }

  async function handleApprove(
    app: SpecialistApplication
  ): Promise<AdminApplicationMutationResult> {
    if (!permissions.canApproveApplications) {
      return { ok: false, message: "Missing permission to approve applications." };
    }
    const approved = await approveApplication(app);
    if (!approved.ok) return approved;
    const activated = await activateFromApplication(approved.application);
    if (!activated.ok) {
      return {
        ok: false,
        message:
          activated.message ||
          "Approved in queue, but could not publish to Marketplace. Try Convert to active specialist.",
        application: approved.application,
      };
    }
    return activated;
  }

  async function handleReject(
    app: SpecialistApplication
  ): Promise<AdminApplicationMutationResult> {
    if (!permissions.canApproveApplications) {
      return { ok: false, message: "Missing permission to reject applications." };
    }
    return rejectApplication(app);
  }

  async function handleActivate(
    app: SpecialistApplication
  ): Promise<AdminApplicationMutationResult> {
    if (!permissions.canApproveApplications) {
      return { ok: false, message: "Missing permission to activate specialists." };
    }
    return activateApplicationWithEdits(app);
  }

  async function handleArchiveSpecialist(
    app: SpecialistApplication
  ): Promise<AdminApplicationMutationResult> {
    if (!permissions.canApproveApplications) {
      return { ok: false, message: "Missing permission to archive applications." };
    }
    return archiveApplication(app);
  }

  return (
    <div className="admin-apple-layout">
      {/* Luxury Dark SMOAC Top Bar & Navigation */}
      <header className="admin-apple-topbar">
        <div className="admin-apple-topbar__inner">
          <div className="admin-apple-topbar__brand">
            <div className="admin-apple-topbar__logo">
              <SmoacWordmark
                variant="compact"
                tone="white"
                priority
                className="admin-apple-topbar__wordmark"
              />
            </div>
            <div className="admin-apple-topbar__status">
              <span className="admin-apple-topbar__pulse-dot" />
              <span className="admin-apple-topbar__status-label">CONTROL</span>
            </div>
          </div>

          <div className="admin-apple-topbar__actions">
            <button
              type="button"
              className="admin-apple-topbar__refresh-btn"
              onClick={() => void handleRefresh()}
              disabled={refreshing}
              title="Refresh"
              aria-label="Refresh"
              aria-busy={refreshing}
            >
              <svg
                className="admin-apple-topbar__refresh-icon"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M21.5 2v6h-6M21.34 15.57a10 10 0 1 1-.57-8.38l5.67-5.67" />
              </svg>
            </button>

            <div className="admin-apple-topbar__user-pill">
              <div className="admin-apple-topbar__user-text">
                <span className="admin-apple-topbar__user-name">
                  {adminDisplayName}
                </span>
                <span className="admin-apple-topbar__user-role">
                  {isOwnerAdmin ? "CEO" : roleLabel}
                </span>
              </div>
              <div className="admin-apple-topbar__user-avatar" aria-hidden="true">
                {getInitials(adminDisplayName)}
              </div>
            </div>

            <button
              type="button"
              className="admin-apple-topbar__signout-btn"
              onClick={handleSignOut}
              title="Sign out"
            >
              Sign out
            </button>
          </div>
        </div>

        {/* Minimalist Horizontal Navigation Bar Directly Below */}
        <div className="admin-apple-topbar__nav-bar">
          <div className="admin-apple-topbar__nav-inner">
            <AdminSectionNav
              activeId={resolvedSection}
              allowedSectionIds={allowedSectionIds}
              badgeCounts={sectionBadgeCounts}
              onSelect={setActiveSection}
            />
          </div>
        </div>
      </header>

      {/* Main Admin Page Container */}
      <main className="admin-apple-main">
        {/* Active Tab Panel */}
        <div
          className="admin-apple-panel"
          role="tabpanel"
          id={`admin-panel-${resolvedSection}`}
          aria-labelledby={`admin-tab-${resolvedSection}`}
        >
          <div
            key={`${resolvedSection}-${contentRefreshKey}`}
            className="admin-apple-panel-layer"
          >
            {resolvedSection === "overview" &&
            (permissions.canViewOverview || permissions.canViewRevenue) ? (
              <AdminExecutiveRevenueSnapshot
                refreshKey={specialistKey}
                pulse={pulse}
                onOpenSection={setActiveSection}
              />
            ) : null}

            {resolvedSection === "applications" ? (
              <AdminApplicationsPanel
                specialistApplications={allApplications}
                clientApplications={clientApplications}
                permissions={permissions}
                onSaveSpecialist={handleSaveApplication}
                onApproveSpecialist={handleApprove}
                onRejectSpecialist={handleReject}
                onArchiveSpecialist={handleArchiveSpecialist}
                onActivateSpecialist={handleActivate}
                onSaveClient={async (app) => {
                  if (!permissions.canApproveApplications) {
                    return {
                      ok: false,
                      message: "Missing permission to edit applications.",
                    };
                  }
                  return saveClientApplicationEdits(app);
                }}
                onApproveClient={async (app) => {
                  if (!permissions.canApproveApplications) {
                    return {
                      ok: false,
                      message: "Missing permission to approve applications.",
                    };
                  }
                  return approveClientApplication(app);
                }}
                onRejectClient={async (app) => {
                  if (!permissions.canApproveApplications) {
                    return {
                      ok: false,
                      message: "Missing permission to reject applications.",
                    };
                  }
                  return rejectClientApplication(app);
                }}
                onArchiveClient={async (app) => {
                  if (!permissions.canApproveApplications) {
                    return {
                      ok: false,
                      message: "Missing permission to archive applications.",
                    };
                  }
                  return archiveClientApplication(app);
                }}
              />
            ) : null}

            {resolvedSection === "specialists" ? (
              <AdminSpecialistsPanel
                specialists={specialists}
                permissions={permissions}
                isOwnerAdmin={isOwnerAdmin}
                billingById={billingById}
                onVisibilityChange={async (
                  id,
                  visibility: AdminSpecialistVisibility
                ) => {
                  if (!permissions.canEditSpecialists) return;
                  await setSpecialistVisibility(id, visibility);
                }}
                onFeaturedChange={(id, value) => {
                  if (!permissions.canFeatureSpecialists) return;
                  void setSpecialistFlag(id, "featured", value);
                }}
                onSponsoredChange={(id, value) => {
                  if (!permissions.canFeatureSpecialists) return;
                  void setSpecialistFlag(id, "sponsored", value);
                }}
                onTopRankedChange={(id, value) => {
                  if (!permissions.canFeatureSpecialists) return;
                  void setSpecialistFlag(id, "topRanked", value);
                }}
                onPremiumChange={(id, value) => {
                  if (!permissions.canFeatureSpecialists) return;
                  void setSpecialistFlag(id, "isPremium", value);
                }}
                onBasicsChange={(id, basics) => {
                  if (!permissions.canEditSpecialists) return;
                  void updateSpecialistBasics(id, basics);
                }}
                onProtectedChange={(id, value) => {
                  if (!permissions.canEditSpecialists) return;
                  void setSpecialistProtected(id, value);
                }}
                onAccountKindChange={(id, value) => {
                  if (!permissions.canEditSpecialists) return;
                  void setSpecialistAccountKind(id, value);
                }}
              />
            ) : null}

            {resolvedSection === "clients" && permissions.canViewClients ? (
              <AdminClientsPanel canDelete={isOwnerAdmin} />
            ) : null}

            {resolvedSection === "reports" ? <AdminReportsPanel /> : null}

            {resolvedSection === "email" && permissions.canManageEmails ? (
              <AdminEmailPanel />
            ) : null}

            {resolvedSection === "outreach" && permissions.canManageEmails ? (
              <AdminOutreachPanel />
            ) : null}

            {resolvedSection === "revenue" && permissions.canViewRevenue ? (
              <AdminOwnerRevenuePanel />
            ) : null}

            {resolvedSection === "team" && permissions.canManageAdmins ? (
              <AdminTeamPanel />
            ) : null}

            {resolvedSection === "settings" && permissions.canManageSettings ? (
              <AdminSettingsPanel />
            ) : null}
          </div>
        </div>
      </main>

      {/* Floating Jarvis Assistant */}
      <AdminJarvisFloatingWidget pulse={pulse} adminName={adminDisplayName} />

      {refreshing
        ? createPortal(
            <div className="admin-refresh-overlay">
              <SmoacLoader size="large" label="Refreshing" />
            </div>,
            document.body
          )
        : null}
    </div>
  );
}
