"use client";

import { useEffect, useMemo } from "react";
import { useRouter } from "next/navigation";
import { HorizontalCarousel } from "@/components/ui/HorizontalCarousel";
import {
  useExplicitUserCoordinates,
  useExplicitUserCoordinatesKey,
} from "@/hooks/useActiveUserCoordinates";
import { usePersonalizationCity } from "@/hooks/usePersonalizationCity";
import {
  useFrozenTrainerList,
  useMarketplaceRailEpoch,
} from "@/hooks/useFrozenTrainerList";
import { useHydrated } from "@/hooks/useHydrated";
import { primePublicCatalogFromSSR } from "@/lib/approved-specialist-profiles-store";
import { listPublicMarketplaceTrainers } from "@/lib/marketplace-public-catalog";
import { listClosestTrainers } from "@/lib/personalized-trainers";
import type { PublicCatalogMode } from "@/lib/public-catalog-mode";
import { trainerProfilePath } from "@/lib/trainer-profile-path";
import type { Trainer } from "@/types/trainer";
import { HomePortraitSpecialistCard } from "./HomePortraitSpecialistCard";

/**
 * Closest specialists once the visitor has set a ZIP or device location.
 * Hidden until then so the marketplace does not show a second location prompt.
 */
export function NearbySpecialists({
  initialCatalog,
  catalogMode = "live",
}: {
  initialCatalog?: Trainer[];
  catalogMode?: PublicCatalogMode;
}) {
  const router = useRouter();
  const hydrated = useHydrated();
  const placeName = usePersonalizationCity();
  const userCoords = useExplicitUserCoordinates();
  const coordsKey = useExplicitUserCoordinatesKey();

  useEffect(() => {
    primePublicCatalogFromSSR(initialCatalog, catalogMode);
  }, [initialCatalog, catalogMode]);

  const refreshEpoch = useMarketplaceRailEpoch("home-nearby");

  const closest = useMemo(() => {
    if (!hydrated || !userCoords) return [];
    return listClosestTrainers(
      listPublicMarketplaceTrainers({
        includeBrowserState: hydrated,
        remoteApproved: catalogMode === "live" ? initialCatalog : undefined,
        catalogMode,
      }),
      userCoords
    );
  }, [hydrated, coordsKey, userCoords, initialCatalog, catalogMode, refreshEpoch]);
  const trainers = useFrozenTrainerList(closest, "home-nearby", {
    commit: hydrated && closest.length > 0,
  });

  useEffect(() => {
    if (!hydrated || trainers.length === 0) return;
    for (const trainer of trainers.slice(0, 4)) {
      try {
        router.prefetch(trainerProfilePath(trainer));
      } catch {
        /* prefetch is best-effort */
      }
    }
  }, [hydrated, trainers, router]);

  if (!hydrated || !userCoords || trainers.length === 0) return null;

  const title = placeName ? `Near ${placeName}` : "Nearby";

  return (
    <section
      className="home-new home-nearby home-section-aurora"
      aria-labelledby="home-nearby-heading"
    >
      <div className="home-section__inner mx-auto max-w-7xl px-4 sm:px-6">
        <header className="home-section__header">
          <h2 id="home-nearby-heading" className="home-section__title">
            {title}
          </h2>
        </header>

        <HorizontalCarousel
          className="home-new__carousel"
          ariaLabel={title}
          desktopArrows
        >
          {trainers.map((trainer, index) => (
            <HomePortraitSpecialistCard
              key={trainer.id}
              trainer={trainer}
              priority={index < 2}
              impressionSurface="home_nearby"
            />
          ))}
        </HorizontalCarousel>
      </div>
    </section>
  );
}
