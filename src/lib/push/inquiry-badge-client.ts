import { isNativeShell } from "@/lib/native-billing";

/** Ask the server to set the iPhone icon to the unread inquiry count. */
export function requestInquiryAppBadgeSync(): void {
  if (typeof window === "undefined" || !isNativeShell()) return;
  void fetch("/api/push/badge", {
    method: "POST",
    credentials: "same-origin",
  });
}
