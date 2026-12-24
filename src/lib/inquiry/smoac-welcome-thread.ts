import { LOGO_ICON_SRC } from "@/lib/brand";
import { isSmoacWelcomeConversationId } from "@/lib/inquiry/inquiry-paths";
import type { InquiryClientPreview } from "@/lib/inquiry/inquiry-client-preview";
import type { InquiryConversationRow } from "@/types/inquiry";

export const SMOAC_WELCOME_SOURCE = "smoac_welcome";
export const SMOAC_TEAM_LOCAL_USER_ID = "smoac-team";
export const SMOAC_TEAM_DISPLAY_NAME = "SMOAC Team";
export const SMOAC_WELCOME_ACTION_LABEL = "Welcome";
export const SMOAC_TEAM_AVATAR_SRC = LOGO_ICON_SRC;
export const SMOAC_WELCOME_HELP_ACK_BODY = "Got it. We’ll reply here.";

export function smoacWelcomeConversationId(specialistId: string): string {
  return `smoac-welcome-${specialistId.trim()}`;
}

export { isSmoacWelcomeConversationId } from "@/lib/inquiry/inquiry-paths";

export function isSmoacWelcomeConversation(
  conversation: Pick<InquiryConversationRow, "source" | "client_user_id" | "id">
): boolean {
  return (
    conversation.source === SMOAC_WELCOME_SOURCE ||
    conversation.client_user_id === SMOAC_TEAM_LOCAL_USER_ID ||
    isSmoacWelcomeConversationId(conversation.id)
  );
}

export function smoacWelcomeAvatarUrl(stored?: string | null): string {
  const trimmed = stored?.trim() ?? "";
  return trimmed || SMOAC_TEAM_AVATAR_SRC;
}

export function buildSmoacWelcomeInquiryBody(firstName?: string): string {
  const name = firstName?.trim().split(/\s+/)[0] ?? "";
  const hello = name ? `Hi ${name} — welcome to SMOAC.` : "Welcome to SMOAC.";

  return `${hello}

Clients reach you in Inquiries. Reply there to keep everything in one thread.

Use Edit Profile for photos and how you show up on Marketplace.

We’ll only send this once. Reply here if you need help.`;
}

/** Ack once until SMOAC Team sends a real reply. Follow-ups still email support. */
export function shouldAcknowledgeSmoacWelcomeHelp(
  lastTeamBody: string | undefined
): boolean {
  return (lastTeamBody ?? "").trim() !== SMOAC_WELCOME_HELP_ACK_BODY;
}

export function isSmoacTeamInquiryLead(lead: {
  id: string;
  name: string;
  clientUserId?: string;
  actionLabel?: string;
}): boolean {
  if (isSmoacWelcomeConversationId(lead.id)) return true;
  if (lead.clientUserId === SMOAC_TEAM_LOCAL_USER_ID) return true;
  return (
    lead.name.trim() === SMOAC_TEAM_DISPLAY_NAME &&
    lead.actionLabel === SMOAC_WELCOME_ACTION_LABEL
  );
}

export function smoacTeamClientPreview(
  conversationId: string
): InquiryClientPreview {
  return {
    conversationId,
    profileKind: "house",
    name: SMOAC_TEAM_DISPLAY_NAME,
    avatarUrl: SMOAC_TEAM_AVATAR_SRC,
    location: "",
    goals: [
      "Help specialists get found",
      "Keep inquiries in one thread",
      "Stay out of the way until you need us",
    ],
    professions: [
      "Clear profiles",
      "Specialists who show up",
      "Replies in the thread",
    ],
    specialties: ["Marketplace", "Inquiries", "Profile polish"],
    budgetLabel: "",
    sessionFormat: "",
    genderPreference: "",
    radiusLabel: "",
    inquiryTopics: ["Welcome"],
  };
}
