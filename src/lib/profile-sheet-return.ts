import type { AppRouterInstance } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { isTrainerProfilePath } from "@/lib/motion";
import { prepareNavScrollReset } from "@/lib/mobile-chrome";
import { SITE_ROUTES } from "@/lib/navigation";

/**
 * Where the profile sheet should land when the user hits X.
 * Picks replace the specialist in-place and must not overwrite this.
 */
let returnHref: string = SITE_ROUTES.explore;

/**
 * Scroll of the listing under the sheet. Closing must put the user back
 * on that same spot — Marketplace otherwise pins itself to the top whenever
 * the profile URL goes away.
 */
let pendingHref: string | null = null;
let pendingY = 0;
let armedHref: string | null = null;
let armedY = 0;
let armToken = 0;

function normalizeHref(pathname: string, search = ""): string {
  const path = pathname.trim() || SITE_ROUTES.home;
  const query = search.startsWith("?") ? search : search ? `?${search}` : "";
  return `${path}${query}`;
}

export function trackProfileSheetReturnPath(pathname: string, search = ""): void {
  if (isTrainerProfilePath(pathname)) return;
  returnHref = normalizeHref(pathname, search);
}

export function getProfileSheetReturnPath(): string {
  const href = returnHref.trim() || SITE_ROUTES.explore;
  const pathname = href.split("?")[0] || SITE_ROUTES.explore;
  if (isTrainerProfilePath(pathname)) return SITE_ROUTES.explore;
  return href;
}

function splitHref(href: string): { pathname: string; search: string } {
  const queryIndex = href.indexOf("?");
  if (queryIndex === -1) {
    return { pathname: href || SITE_ROUTES.explore, search: "" };
  }
  return {
    pathname: href.slice(0, queryIndex) || SITE_ROUTES.explore,
    search: href.slice(queryIndex),
  };
}

function readWindowScrollY(): number {
  return (
    window.scrollY ||
    document.documentElement.scrollTop ||
    document.body.scrollTop ||
    0
  );
}

function pinWindowScrollY(y: number, href: string): void {
  armedHref = href;
  armedY = y;
  const token = ++armToken;
  const apply = () => {
    if (token !== armToken || typeof window === "undefined") return;
    try {
      window.scrollTo({ top: y, left: 0, behavior: "instant" });
    } catch {
      window.scrollTo(0, y);
    }
    document.documentElement.scrollTop = y;
    document.body.scrollTop = y;
  };
  apply();
  requestAnimationFrame(() => {
    apply();
    requestAnimationFrame(apply);
  });
  for (const delay of [16, 50, 100, 200, 400]) {
    window.setTimeout(apply, delay);
  }
}

function disarmListingScroll(): void {
  pendingHref = null;
  armedHref = null;
  armToken += 1;
}

/** Call on the listing, before the profile URL is pushed. */
export function rememberProfileSheetListingScroll(): void {
  if (typeof window === "undefined") return;
  trackProfileSheetReturnPath(window.location.pathname, window.location.search);
  const href = getProfileSheetReturnPath();
  const { pathname } = splitHref(href);
  if (isTrainerProfilePath(pathname)) return;
  pendingHref = href;
  pendingY = readWindowScrollY();
}

export function hasPendingProfileSheetListingScroll(
  pathname: string,
  search = ""
): boolean {
  return pendingHref != null && pendingHref === normalizeHref(pathname, search);
}

/** True while a close is putting this listing back to its saved offset. */
export function isProfileSheetListingScrollArmed(
  pathname: string,
  search = ""
): boolean {
  const href = normalizeHref(pathname, search);
  return pendingHref === href || armedHref === href;
}

/** Put the listing back after the sheet lock drops, without clearing the save. */
export function reapplyProfileSheetListingScroll(): void {
  if (typeof window === "undefined") return;
  if (pendingHref) {
    pinWindowScrollY(pendingY, pendingHref);
    return;
  }
  if (armedHref) pinWindowScrollY(armedY, armedHref);
}

/**
 * Route landed. Restore when it is the listing that opened the sheet.
 * Any other page drops the saved offset so a later visit is not yanked back.
 */
export function settleProfileSheetListingScroll(
  pathname: string,
  search = ""
): boolean {
  if (typeof window === "undefined") return false;
  if (isTrainerProfilePath(pathname)) return false;
  const href = normalizeHref(pathname, search);
  if (pendingHref) {
    if (href !== pendingHref) {
      disarmListingScroll();
      return false;
    }
    const y = pendingY;
    pendingHref = null;
    pinWindowScrollY(y, href);
    return true;
  }
  if (armedHref && href !== armedHref) {
    armedHref = null;
    armToken += 1;
  }
  return false;
}

/**
 * Profile opens that pushed a history entry. One push (picks replace in
 * place) can close with back(), which keeps the listing mounted.
 * A deeper trainer stack still jumps straight back to the listing.
 */
let sheetHistoryDepth = 0;

export function noteProfileSheetHistoryPush(): void {
  sheetHistoryDepth += 1;
}

export function noteProfileSheetHistoryPop(): void {
  if (sheetHistoryDepth > 0) sheetHistoryDepth -= 1;
}

/** Close the sheet onto the page that opened it — never walk trainer history. */
export function navigateToProfileSheetReturn(
  router: Pick<AppRouterInstance, "replace" | "back">
): void {
  const href = getProfileSheetReturnPath();
  const { pathname, search } = splitHref(href);
  if (hasPendingProfileSheetListingScroll(pathname, search)) {
    reapplyProfileSheetListingScroll();
  } else {
    prepareNavScrollReset(pathname);
  }
  if (sheetHistoryDepth === 1) {
    sheetHistoryDepth = 0;
    router.back();
    return;
  }
  sheetHistoryDepth = 0;
  try {
    router.replace(href, { scroll: false });
  } catch {
    if (typeof window !== "undefined") window.location.assign(href);
  }
}
