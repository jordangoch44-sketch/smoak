"use client";

import { usePathname } from "next/navigation";
import { useLayoutEffect } from "react";
import { isExploreNavPath } from "@/lib/mobile-bottom-nav";
import {
  disarmExploreMapShellScrollLock,
  installIosOverscrollRecovery,
  setBottomNavPanelBodyActive,
} from "@/lib/mobile-chrome";
import { scrubStaleChromeBodyOverlays } from "@/lib/chrome-body-classes";
import { notifyExploreMapLayout } from "@/lib/explore-map-layout";
import {
  settleProfileSheetListingScroll,
  trackProfileSheetReturnPath,
} from "@/lib/profile-sheet-return";

/** Clears stale scroll locks when leaving Search or after interrupted tab transitions. */
export function SiteRouteScrollHygiene() {
  const pathname = usePathname();

  useLayoutEffect(() => {
    return installIosOverscrollRecovery();
  }, []);

  useLayoutEffect(() => {
    if (typeof window !== "undefined") {
      const search = window.location.search;
      trackProfileSheetReturnPath(pathname, search);
      settleProfileSheetListingScroll(pathname, search);
    }
    scrubStaleChromeBodyOverlays();
    if (!isExploreNavPath(pathname)) {
      disarmExploreMapShellScrollLock();
    } else {
      notifyExploreMapLayout();
    }
    setBottomNavPanelBodyActive(false);
  }, [pathname]);

  return null;
}
