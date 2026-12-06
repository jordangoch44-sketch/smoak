import {
  isHomeNavPath,
  isSpecialistDashboardOverviewTab,
  isSpecialistDashboardProfileTab,
  isSpecialistInquiriesTab,
} from "@/lib/mobile-bottom-nav";

/** Fired after a pull-to-refresh fetch so mounted screens can adopt new data. */
export const PULL_REFRESH_EVENT = "smoac:pull-refresh";

export type PullRefreshSurface = "marketplace" | "business" | "inquiries" | "live";

const BLOCKING_BODY_CLASSES = [
  "menu-open",
  "drawer-open",
  "explore-search-open",
  "location-selector-open",
  "profile-sheet-open",
  "inquiry-sheet-open",
  "inquiry-inbox-open",
  "specialist-edit-profile-open",
  "specialist-live-edit-open",
  "gallery-modal-open",
  "profile-image-preview-open",
  "modal-open",
  "review-modal-open",
  "saved-panel-open",
  "login-gate-open",
  "site-location-gate-open",
  "specialist-profile-welcome-open",
  "complete-account-lock",
  "client-profile-sheet-open",
  "client-workouts-open",
  "admin-review-open",
  "seo-browse-open",
  "bottom-nav-panel-active",
] as const;

export function pullRefreshSurface(
  pathname: string,
  searchParams: URLSearchParams | null
): PullRefreshSurface | null {
  if (isHomeNavPath(pathname)) return "marketplace";
  if (isSpecialistDashboardOverviewTab(pathname, searchParams)) return "business";
  if (isSpecialistInquiriesTab(pathname, searchParams)) return "inquiries";
  if (isSpecialistLiveProfileView(pathname, searchParams)) return "live";
  return null;
}

/** Owner live view on the Profile tab. The full editor is a different page. */
function isSpecialistLiveProfileView(
  pathname: string,
  searchParams: URLSearchParams | null
): boolean {
  if (!isSpecialistDashboardProfileTab(pathname, searchParams)) return false;
  const view = searchParams?.get("view")?.trim().toLowerCase() ?? "";
  return view !== "edit";
}

export function isPullRefreshBlocked(): boolean {
  if (typeof document === "undefined") return true;
  const body = document.body;
  return BLOCKING_BODY_CLASSES.some((name) => body.classList.contains(name));
}

export function requestPullRefresh(surface: PullRefreshSurface): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent(PULL_REFRESH_EVENT, { detail: { surface } })
  );
}
