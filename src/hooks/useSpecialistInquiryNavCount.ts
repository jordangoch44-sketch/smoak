"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useAuthSession } from "@/hooks/useAuthSession";
import { isNativeShell } from "@/lib/native-billing";
import { requestInquiryAppBadgeSync } from "@/lib/push/inquiry-badge-client";
import { loadSpecialistInquiryLeads } from "@/lib/inquiry/inquiry-inbox";
import { subscribeInquiryInbox } from "@/lib/inquiry/inquiry-inbox-state";
import { listHiddenInquiryIds } from "@/lib/inquiry/inquiry-hidden-store";
import { isInquiryFlaggedUnread } from "@/lib/inquiry/inquiry-unread-flag-store";
import { resolveManagedSpecialistId } from "@/lib/managed-specialist-profile";
import { subscribeSpecialistApplications } from "@/lib/specialist-application-storage";
import { getUserRole } from "@/lib/specialist-saves";

const noopSubscribe = () => () => {};

/**
 * Unread inquiries for the specialist Inquiries tab.
 * Stays until those conversations are opened or marked read.
 */
export function useSpecialistInquiryNavCount(): number {
  const { session } = useAuthSession();
  const isSpecialist = getUserRole(session) === "specialist";
  const email = session?.email;
  const userId = session?.userId;
  const specialistId = useSyncExternalStore(
    isSpecialist ? subscribeSpecialistApplications : noopSubscribe,
    () => (isSpecialist ? resolveManagedSpecialistId(email, userId) : null),
    () => null
  );
  const [count, setCount] = useState(0);
  const [countReady, setCountReady] = useState(false);
  const syncedBadge = useRef<number | null>(null);

  useEffect(() => {
    if (!specialistId) {
      setCount(0);
      setCountReady(false);
      return;
    }

    let cancelled = false;
    let generation = 0;

    function load() {
      const id = specialistId;
      if (!id) return;
      const request = ++generation;
      void loadSpecialistInquiryLeads(id).then((leads) => {
        if (cancelled || request !== generation) return;
        const hidden = new Set(listHiddenInquiryIds(id));
        setCount(
          leads.filter((lead) => {
            if (hidden.has(lead.id)) return false;
            return lead.unread || isInquiryFlaggedUnread(id, lead.id);
          }).length
        );
        setCountReady(true);
      });
    }

    load();
    window.addEventListener("smoac:inquiry-updated", load);
    window.addEventListener("smoac:specialist-inquiry-notifications", load);
    window.addEventListener("focus", load);
    const unsubscribe = subscribeInquiryInbox({
      column: "specialist_id",
      value: specialistId,
    });

    return () => {
      cancelled = true;
      unsubscribe();
      window.removeEventListener("smoac:inquiry-updated", load);
      window.removeEventListener("smoac:specialist-inquiry-notifications", load);
      window.removeEventListener("focus", load);
    };
  }, [specialistId]);

  useEffect(() => {
    if (!isSpecialist || !countReady || !isNativeShell()) return;
    if (syncedBadge.current === count) return;
    syncedBadge.current = count;
    requestInquiryAppBadgeSync();
  }, [count, countReady, isSpecialist]);

  return count;
}
