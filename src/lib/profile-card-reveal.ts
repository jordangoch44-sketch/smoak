import {
  decodePublicTrainerKey,
  type TrainerPublicIdentity,
} from "@/lib/trainer-profile-path";

const REVEAL_WINDOW_MS = 8000;

let pending: { key: string; at: number } | null = null;

/** Card tap opened this profile — hero name and price should reveal. */
export function markProfileCardReveal(href: string): void {
  const match = href.match(/\/trainers\/([^/?#]+)/);
  if (!match?.[1]) return;
  const key = decodePublicTrainerKey(match[1]).toLowerCase();
  if (!key) return;
  pending = { key, at: Date.now() };
}

export function shouldRevealProfileFromCard(
  trainer: TrainerPublicIdentity
): boolean {
  if (!pending) return false;
  if (Date.now() - pending.at > REVEAL_WINDOW_MS) {
    pending = null;
    return false;
  }
  if (trainer.id.toLowerCase() === pending.key) return true;
  const slug = trainer.slug?.trim().toLowerCase();
  return Boolean(slug && slug === pending.key);
}
