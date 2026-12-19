/**
 * Meta Pixel (`fbq`) — loaded only when NEXT_PUBLIC_META_PIXEL_ID is set.
 * Tracking calls go through `lib/analytics/meta.ts`, never raw `fbq` in UI.
 */

type MetaFbqCommand = "init" | "track" | "trackCustom" | "consent" | "set";

interface MetaFbq {
  (
    command: MetaFbqCommand | string,
    eventOrId: string,
    params?: Record<string, unknown>,
    options?: { eventID?: string }
  ): void;
  callMethod?: (...args: unknown[]) => void;
  queue: unknown[];
  loaded: boolean;
  version: string;
  push: MetaFbq;
}

interface Window {
  fbq?: MetaFbq;
  _fbq?: MetaFbq;
}
