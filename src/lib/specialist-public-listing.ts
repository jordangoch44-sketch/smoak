import { isMonetizationEnabled } from "@/lib/monetization";
import type { Trainer, TrainerIntroVideo } from "@/types/trainer";

/**
 * Public listing. Profile media stays visible.
 * While SMOAC is not selling placement, paid rails and sort pins are cleared.
 */
export function applyPublicMembershipVisibility(trainer: Trainer): Trainer {
  if (!isMonetizationEnabled()) {
    return {
      ...trainer,
      sponsored: false,
      featured: false,
      categorySpotlight: false,
      topRanked: false,
    };
  }
  return trainer;
}

/** Owner Live tab — intro clip saved on the listing. */
export function resolveOwnerLiveLockedIntro(
  trainer: Trainer
): TrainerIntroVideo | undefined {
  return trainer.introVideo?.src?.trim() ? trainer.introVideo : undefined;
}
