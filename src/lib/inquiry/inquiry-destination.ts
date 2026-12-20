import { TRAINER_INQUIRY_UNAVAILABLE_MESSAGE } from "@/lib/inquiry/inquiry-unavailable";
import { SUPPORT_EMAIL } from "@/lib/site-contact";

export { TRAINER_INQUIRY_UNAVAILABLE_MESSAGE };

const EMAIL_SHAPE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * A trainer inbox we can send to. The support address is never a trainer
 * destination, even when it was saved on the listing.
 */
export function privateInquiryEmail(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim().toLowerCase();
  if (!EMAIL_SHAPE.test(trimmed)) return null;
  if (trimmed === SUPPORT_EMAIL) return null;
  return trimmed;
}

/** First real trainer inbox in priority order. Support and blanks are skipped. */
export function firstPrivateInquiryEmail(
  values: readonly unknown[]
): string | null {
  for (const value of values) {
    const email = privateInquiryEmail(value);
    if (email) return email;
  }
  return null;
}

export function emailFromRecord(value: unknown): unknown {
  if (!value || typeof value !== "object" || !("email" in value)) return null;
  return (value as { email?: unknown }).email;
}
