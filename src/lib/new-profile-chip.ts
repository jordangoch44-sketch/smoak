import { NEW_PROFILE_CHIP_SESSION_KEY } from "@/lib/dev-storage-keys";

const NEW_PROFILE_CHIP_EVENT = "smoac:new-profile-chip";

/** Show the one-time chip on the client profile, even if that page is already open. */
export function armNewProfileChip(): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(NEW_PROFILE_CHIP_SESSION_KEY, "1");
  } catch {
    /* private mode */
  }
  window.dispatchEvent(new Event(NEW_PROFILE_CHIP_EVENT));
}

export function subscribeNewProfileChip(onChange: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  window.addEventListener(NEW_PROFILE_CHIP_EVENT, onChange);
  return () => window.removeEventListener(NEW_PROFILE_CHIP_EVENT, onChange);
}

export function peekNewProfileChip(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.sessionStorage.getItem(NEW_PROFILE_CHIP_SESSION_KEY) === "1";
  } catch {
    return false;
  }
}

/** Drop the chip for good in this tab. A later visit will not show it. */
export function clearNewProfileChip(): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.removeItem(NEW_PROFILE_CHIP_SESSION_KEY);
  } catch {
    /* private mode */
  }
}
