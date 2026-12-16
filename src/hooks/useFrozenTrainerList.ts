"use client";

import { useEffect, useState } from "react";
import { PULL_REFRESH_EVENT } from "@/lib/pull-to-refresh";
import type { Trainer } from "@/types/trainer";

/**
 * Marketplace rail order for this page load.
 * A profile sheet remounts the rails; component state would shuffle again.
 * Cleared only by a marketplace pull-to-refresh. A full reload starts empty.
 */
type FrozenRail = {
  trainers: Trainer[];
};

const rails = new Map<string, FrozenRail>();

function isMarketplaceRefresh(event: Event): boolean {
  const surface = (event as CustomEvent<{ surface?: string }>).detail?.surface;
  return surface === "marketplace";
}

/** Bumps when a marketplace pull-to-refresh should deal a new rail order. */
export function useMarketplaceRailEpoch(railKey: string): number {
  const [epoch, setEpoch] = useState(0);

  useEffect(() => {
    const onRefresh = (event: Event) => {
      if (!isMarketplaceRefresh(event)) return;
      rails.delete(railKey);
      setEpoch((value) => value + 1);
    };
    window.addEventListener(PULL_REFRESH_EVENT, onRefresh);
    return () => window.removeEventListener(PULL_REFRESH_EVENT, onRefresh);
  }, [railKey]);

  return epoch;
}

/**
 * Keep the first committed order for `railKey`.
 * Later shuffles (catalog refresh, profile close) reuse it.
 * Pass `commit` only for the order that should stick — after hydration,
 * once a shuffle or distance sort is ready.
 */
export function useFrozenTrainerList(
  trainers: Trainer[],
  railKey: string,
  options?: { commit?: boolean }
): Trainer[] {
  const commit = options?.commit === true;

  if (typeof window === "undefined") return trainers;

  const frozen = rails.get(railKey);
  if (frozen) {
    const byId = new Map(trainers.map((trainer) => [trainer.id, trainer]));
    let changed = false;
    const next = frozen.trainers.map((trainer) => {
      const updated = byId.get(trainer.id);
      if (!updated || updated === trainer) return trainer;
      changed = true;
      return updated;
    });
    if (!changed) return frozen.trainers;
    const updated = { trainers: next };
    rails.set(railKey, updated);
    return next;
  }

  if (!commit || trainers.length === 0) return trainers;

  rails.set(railKey, { trainers });
  return trainers;
}
