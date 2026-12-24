import { SUPPORT_EMAIL } from "@/lib/site-contact";
import { isMarketplaceSupabaseActive } from "@/lib/auth/marketplace-auth";
import {
  findLocalWelcomeInquiry,
  saveLocalSmoacWelcomeInquiry,
} from "@/lib/inquiry/inquiry-local-store";
import {
  SMOAC_TEAM_AVATAR_SRC,
  buildSmoacWelcomeInquiryBody,
} from "@/lib/inquiry/smoac-welcome-thread";

export {
  SMOAC_TEAM_AVATAR_SRC,
  SMOAC_TEAM_DISPLAY_NAME,
  SMOAC_TEAM_LOCAL_USER_ID,
  SMOAC_WELCOME_ACTION_LABEL,
  SMOAC_WELCOME_HELP_ACK_BODY,
  SMOAC_WELCOME_SOURCE,
  buildSmoacWelcomeInquiryBody,
  isSmoacWelcomeConversation,
  isSmoacWelcomeConversationId,
  shouldAcknowledgeSmoacWelcomeHelp,
  smoacTeamClientPreview,
  smoacWelcomeAvatarUrl,
  smoacWelcomeConversationId,
} from "@/lib/inquiry/smoac-welcome-thread";

/** Local welcome-thread sender. Public profiles do not import this module. */
export const SMOAC_TEAM_EMAIL = SUPPORT_EMAIL;

export type EnsureSpecialistWelcomeResult = {
  ok: true;
  created: boolean;
  conversationId?: string;
};

/**
 * Idempotent: one SMOAC Team welcome thread per specialist.
 * Prefers the live inquiry tables; falls back to local inbox in dev.
 */
export async function ensureSpecialistWelcomeInquiry(input: {
  specialistId: string;
  specialistName: string;
  specialistUserId: string;
  firstName?: string;
}): Promise<EnsureSpecialistWelcomeResult> {
  const specialistId = input.specialistId.trim();
  if (!specialistId) {
    return { ok: true, created: false };
  }

  if (isMarketplaceSupabaseActive() && typeof window !== "undefined") {
    try {
      const response = await fetch("/api/inquiry/specialist-welcome", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          specialistId,
          specialistName: input.specialistName,
          firstName: input.firstName,
        }),
      });
      const data = (await response.json().catch(() => null)) as
        | {
            ok?: boolean;
            created?: boolean;
            conversationId?: string;
            skipped?: boolean;
            localFallback?: boolean;
          }
        | null;
      if (response.ok && data?.ok && data.conversationId && !data.localFallback) {
        return {
          ok: true,
          created: Boolean(data.created),
          conversationId: data.conversationId,
        };
      }
    } catch {
      /* fall through to local seed */
    }
  }

  const existing = findLocalWelcomeInquiry(specialistId);
  if (existing) {
    return {
      ok: true,
      created: false,
      conversationId: existing.conversation.id,
    };
  }

  const local = saveLocalSmoacWelcomeInquiry({
    specialistId,
    specialistName: input.specialistName,
    specialistUserId: input.specialistUserId,
    body: buildSmoacWelcomeInquiryBody(input.firstName),
    avatarUrl: SMOAC_TEAM_AVATAR_SRC,
    clientEmail: SMOAC_TEAM_EMAIL,
  });

  if (local.created && typeof window !== "undefined") {
    window.dispatchEvent(new Event("smoac:inquiry-updated"));
  }

  return {
    ok: true,
    created: local.created,
    conversationId: local.conversationId,
  };
}

/** Used when the API is unavailable — still only writes once. */
export function specialistHasLocalWelcomeInquiry(specialistId: string): boolean {
  return Boolean(findLocalWelcomeInquiry(specialistId));
}
