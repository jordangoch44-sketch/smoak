"use client";

import { useLayoutEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import {
  forceDocumentScrollTop,
  pinDocumentScrollTop,
} from "@/lib/mobile-chrome";
import {
  isProfileSheetListingScrollArmed,
  settleProfileSheetListingScroll,
} from "@/lib/profile-sheet-return";

/**
 * Marketplace homepage must paint at the top on a fresh visit. Browser scroll
 * restoration and late layout (rails hydrating) can otherwise leave the first
 * view mid-page.
 *
 * The profile sheet keeps this page mounted. Closing it flips the URL back to
 * `/` and must not throw the user to the top.
 */
export function HomeScrollReset() {
  const pathname = usePathname();
  const keepListingScrollRef = useRef(false);

  useLayoutEffect(() => {
    if (pathname !== "/") {
      keepListingScrollRef.current = true;
      return;
    }
    const search = window.location.search;
    if (
      keepListingScrollRef.current ||
      isProfileSheetListingScrollArmed(pathname, search)
    ) {
      settleProfileSheetListingScroll(pathname, search);
      return;
    }
    try {
      history.scrollRestoration = "manual";
    } catch {
      /* ignore */
    }
    forceDocumentScrollTop();
    pinDocumentScrollTop(350);
  }, [pathname]);

  return null;
}
