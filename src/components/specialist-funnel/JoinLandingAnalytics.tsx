"use client";

import { useEffect } from "react";
import { SPECIALIST_JOIN_LANDING_PATH } from "@/lib/specialist-join-landing";
import { trackProductEvent } from "@/lib/product-events";

/** Records the ads landing view once per mount. */
export function JoinLandingAnalytics() {
  useEffect(() => {
    trackProductEvent("specialist_landing_view", {
      user_type: "specialist",
      path: SPECIALIST_JOIN_LANDING_PATH,
    });
  }, []);

  return null;
}
