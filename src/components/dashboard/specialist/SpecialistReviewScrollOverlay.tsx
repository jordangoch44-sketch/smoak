"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { TrainerThumbnail } from "@/components/ui/TrainerThumbnail";
import { TrainerProfessionLabel } from "@/components/trainers/TrainerProfessionLabel";
import { formatIndexableProviderLocation } from "@/lib/seo/specialist-search-places";
import { cn } from "@/lib/utils";
import type { Trainer } from "@/types";

interface SpecialistReviewScrollOverlayProps {
  className?: string;
  portal?: boolean;
  trainer?: Trainer | null;
}

function HourglassIcon({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      aria-hidden
    >
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M7 4.75h10M7 19.25h10M8.2 4.75c0 3.1 1.55 4.7 3.8 6.05 2.25-1.35 3.8-2.95 3.8-6.05M8.2 19.25c0-3.1 1.55-4.7 3.8-6.05 2.25 1.35 3.8 2.95 3.8 6.05"
      />
    </svg>
  );
}

/**
 * Under-review veil. Profile and inquiries keep it inside the page scroller
 * so a swipe still moves the preview with native momentum, while taps stay
 * on the overlay. Business portals a fixed veil because the dashboard page
 * clips overflow and would otherwise drag a sticky overlay off screen.
 */
export function SpecialistReviewScrollOverlay({
  className,
  portal = false,
  trainer = null,
}: SpecialistReviewScrollOverlayProps) {
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const name = trainer?.name?.trim() || "Your profile";
  const area = trainer ? formatIndexableProviderLocation(trainer) : "";

  const overlay = (
    <div
      className={cn("specialist-live-review-overlay", className)}
      role="status"
      aria-live="polite"
    >
      <div className="specialist-live-review-overlay__card">
        <p className="specialist-live-review-overlay__kicker">
          Application under review
        </p>
        {trainer ? (
          <div className="specialist-live-review-overlay__identity">
            <TrainerThumbnail
              src={trainer.image}
              name={name}
              size="square"
              className="specialist-live-review-overlay__avatar"
            />
            <div className="specialist-live-review-overlay__copy">
              <p className="specialist-live-review-overlay__name">{name}</p>
              <TrainerProfessionLabel
                trainer={trainer}
                className="specialist-live-review-overlay__profession"
              />
              {area ? (
                <p className="specialist-live-review-overlay__area">{area}</p>
              ) : null}
            </div>
          </div>
        ) : null}
        <p className="specialist-live-review-overlay__waiting">
          <HourglassIcon className="specialist-live-review-overlay__hourglass" />
          <span>Your profile is waiting to be approved</span>
        </p>
      </div>
    </div>
  );

  if (!portal) return overlay;
  if (!mounted) return null;
  return createPortal(overlay, document.body);
}
