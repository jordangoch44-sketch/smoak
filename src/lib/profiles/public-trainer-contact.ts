import type { SpecialistProfileOverrides } from "@/types/specialist-profile-edit";
import type { Trainer } from "@/types/trainer";

/** Contact addresses that must not leave the server on a public profile. */
const PRIVATE_EMAIL_KEYS = [
  "email",
  "contactEmail",
  "notifyEmail",
  "publicEmail",
  "inquiryEmail",
  "specialistEmail",
] as const;

export function stripPrivateTrainerContact<T extends object>(value: T): T {
  const next = { ...value } as Record<string, unknown>;
  for (const key of PRIVATE_EMAIL_KEYS) {
    delete next[key];
  }
  return next as T;
}

/** Public catalog / profile payload. Sets the inquiry flag and drops emails. */
export function toPublicTrainer(
  trainer: Trainer,
  acceptsInquiries: boolean
): Trainer {
  return {
    ...stripPrivateTrainerContact(trainer),
    acceptsInquiries,
  };
}

/** Public override blob. Phone and listing copy stay; the contact email does not. */
export function toPublicOverrides(
  overrides: SpecialistProfileOverrides
): SpecialistProfileOverrides {
  const next = stripPrivateTrainerContact(overrides);
  delete next.email;
  return next;
}
