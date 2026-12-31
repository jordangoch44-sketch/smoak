"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { JoinLandingCta } from "@/components/specialist-funnel/JoinLandingCta";

const DIRECTION_PX = 18;
const TOP_RESET_PX = 24;

function readJoinLandingScrollY() {
  const main = document.querySelector(".app-main");
  return Math.max(
    window.scrollY || 0,
    document.documentElement.scrollTop || 0,
    document.body.scrollTop || 0,
    main instanceof HTMLElement ? main.scrollTop : 0
  );
}

export function JoinLandingStickyCta({ href }: { href: string }) {
  const [portalTarget, setPortalTarget] = useState<HTMLElement | null>(null);
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    setPortalTarget(document.body);
  }, []);

  useEffect(() => {
    let anchorY = readJoinLandingScrollY();
    let frame = 0;

    const onScroll = () => {
      if (frame) return;
      frame = window.requestAnimationFrame(() => {
        frame = 0;
        const y = readJoinLandingScrollY();

        if (y <= TOP_RESET_PX) {
          setExpanded(false);
          anchorY = y;
          return;
        }

        const delta = y - anchorY;
        if (delta >= DIRECTION_PX) {
          setExpanded(true);
          anchorY = y;
        } else if (delta <= -DIRECTION_PX) {
          setExpanded(false);
          anchorY = y;
        }
      });
    };

    window.addEventListener("scroll", onScroll, { passive: true });
    document.addEventListener("scroll", onScroll, { passive: true, capture: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      document.removeEventListener("scroll", onScroll, true);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, []);

  const bar = (
    <div
      className={
        expanded
          ? "join-landing__sticky join-landing__sticky--expanded"
          : "join-landing__sticky"
      }
    >
      <JoinLandingCta href={href} />
    </div>
  );

  /* Portal to body so overflow/isolation on .app-main cannot jitter position:fixed on iOS. */
  return portalTarget ? createPortal(bar, portalTarget) : bar;
}
