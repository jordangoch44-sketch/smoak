"use client";

import Link from "next/link";
import { SPECIALIST_JOIN_LANDING_COPY } from "@/lib/specialist-join-landing";
import { trackProductEvent } from "@/lib/product-events";

export function JoinLandingCta({
  href,
  className,
}: {
  href: string;
  className?: string;
}) {
  return (
    <Link
      href={href}
      className={className ?? "join-landing__cta"}
      onClick={() => {
        trackProductEvent("specialist_landing_cta_click", {
          user_type: "specialist",
          path: "/join",
        });
      }}
    >
      {SPECIALIST_JOIN_LANDING_COPY.cta}
    </Link>
  );
}
