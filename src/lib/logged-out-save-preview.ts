/**
 * Logged-out save hearts fill red right away. The signup sheet opens one
 * second later. Leaving that sheet clears the preview so the heart goes back.
 */

const PREVIEW_BEFORE_SIGNUP_MS = 1000;

let previewId: string | null = null;
let openTimer: number | null = null;
const listeners = new Set<() => void>();

function emit(): void {
  listeners.forEach((listener) => listener());
}

export function subscribeLoggedOutSavePreview(
  onStoreChange: () => void
): () => void {
  listeners.add(onStoreChange);
  return () => {
    listeners.delete(onStoreChange);
  };
}

export function getLoggedOutSavePreviewSnapshot(): string | null {
  return previewId;
}

export function getLoggedOutSavePreviewServerSnapshot(): string | null {
  return null;
}

/** Fill this specialist's heart now, then run `openModal` after one second. */
export function beginLoggedOutSavePreview(
  specialistId: string,
  openModal: () => void
): void {
  const id = specialistId.trim();
  if (!id) return;
  if (previewId === id && openTimer != null) return;

  if (openTimer != null) {
    window.clearTimeout(openTimer);
    openTimer = null;
  }

  previewId = id;
  emit();

  openTimer = window.setTimeout(() => {
    openTimer = null;
    if (previewId !== id) return;
    openModal();
  }, PREVIEW_BEFORE_SIGNUP_MS);
}

export function clearLoggedOutSavePreview(specialistId?: string): void {
  if (specialistId && previewId !== specialistId.trim()) return;
  if (openTimer != null) {
    window.clearTimeout(openTimer);
    openTimer = null;
  }
  if (previewId == null) return;
  previewId = null;
  emit();
}
