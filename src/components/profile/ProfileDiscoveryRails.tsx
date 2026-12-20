"use client";

import { useMemo } from "react";
import type { Trainer } from "@/types";
import { HorizontalCarousel } from "@/components/ui/HorizontalCarousel";
import { HomePortraitSpecialistCard } from "@/components/home/HomePortraitSpecialistCard";
import { useExplicitUserCoordinates } from "@/hooks/useActiveUserCoordinates";
import { useHydrated } from "@/hooks/useHydrated";
import {
  getAlsoLikeNearTrainer,
  getSponsoredPicksNearTrainer,
} from "@/lib/related-trainers";

interface ProfileDiscoveryRailsProps {
  trainer: Trainer;
}

export function ProfileDiscoveryRails({ trainer }: ProfileDiscoveryRailsProps) {
  const hydrated = useHydrated();
  const viewer = useExplicitUserCoordinates();

  const featured = useMemo(() => {
    if (!hydrated) return [];
    return getSponsoredPicksNearTrainer(trainer, 8);
  }, [hydrated, trainer]);

  const alsoLike = useMemo(() => {
    if (!hydrated) return [];
    return getAlsoLikeNearTrainer(
      trainer,
      8,
      featured.map((card) => card.id),
      viewer
    );
  }, [featured, hydrated, trainer, viewer]);

  if (featured.length === 0 && alsoLike.length === 0) return null;

  return (
    <div className="profile-discovery">
      {featured.length > 0 ? (
        <section
          className="profile-discovery__section profile-discovery__picks"
          aria-labelledby="profile-featured-heading"
        >
          <header className="profile-discovery__header">
            <h2 id="profile-featured-heading" className="profile-discovery__title">
              Picks for you
            </h2>
            <p className="profile-discovery__subtitle">
              Boosted specialists near {trainer.city}.
            </p>
          </header>
          <HorizontalCarousel
            className="profile-discovery__carousel"
            ariaLabel="Picks for you"
          >
            {featured.map((card, index) => (
              <HomePortraitSpecialistCard
                key={card.id}
                trainer={card}
                priority={index < 2}
                impressionSurface="profile_rail"
                replaceCurrentProfile
              />
            ))}
          </HorizontalCarousel>
        </section>
      ) : null}

      {alsoLike.length > 0 ? (
        <section
          className="profile-discovery__section profile-discovery__also"
          aria-labelledby="profile-also-like-heading"
        >
          <header className="profile-discovery__header">
            <h2
              id="profile-also-like-heading"
              className="profile-discovery__title"
            >
              You may also like
            </h2>
          </header>
          <HorizontalCarousel
            className="profile-discovery__carousel"
            ariaLabel="You may also like"
            desktopArrows
          >
            {alsoLike.map((card, index) => (
              <HomePortraitSpecialistCard
                key={card.id}
                trainer={card}
                priority={index < 2}
                impressionSurface="profile_rail"
                replaceCurrentProfile
              />
            ))}
          </HorizontalCarousel>
        </section>
      ) : null}
    </div>
  );
}
