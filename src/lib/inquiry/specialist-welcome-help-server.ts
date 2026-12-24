import type { SupabaseClient } from "@supabase/supabase-js";
import { buildSpecialistWelcomeHelpEmail } from "@/lib/email/specialist-welcome-help-email";
import { sendOutboundEmail } from "@/lib/email/email-transport";
import {
  SMOAC_TEAM_DISPLAY_NAME,
  SMOAC_WELCOME_HELP_ACK_BODY,
  isSmoacWelcomeConversation,
  shouldAcknowledgeSmoacWelcomeHelp,
} from "@/lib/inquiry/smoac-welcome-thread";
import { resolveSmoacTeamUserId } from "@/lib/inquiry/specialist-welcome-inquiry-server";
import { sendInquiryMessagePush } from "@/lib/push/inquiry-push";
import {
  resolveSpecialistNotifyEmail,
  resolveSpecialistUserId,
} from "@/lib/specialist-notify-email";
import { createSupabaseServiceClient } from "@/lib/supabase/service";
import type { InquiryConversationRow } from "@/types/inquiry";

async function lastTeamMessageBody(
  service: SupabaseClient,
  conversationId: string
): Promise<string | undefined> {
  const { data } = await service
    .from("inquiry_messages")
    .select("body")
    .eq("conversation_id", conversationId)
    .eq("sender_role", "client")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  return typeof data?.body === "string" ? data.body : undefined;
}

async function insertWelcomeHelpAck(
  service: SupabaseClient,
  conversation: InquiryConversationRow
): Promise<boolean> {
  const lastTeamBody = await lastTeamMessageBody(service, conversation.id);
  if (!shouldAcknowledgeSmoacWelcomeHelp(lastTeamBody)) return false;

  const teamUserId =
    conversation.client_user_id.trim() ||
    (await resolveSmoacTeamUserId(service));
  if (!teamUserId) {
    console.warn("[SMOAC] Could not ack specialist help — missing team user");
    return false;
  }

  const now = new Date().toISOString();
  const { error } = await service.from("inquiry_messages").insert({
    conversation_id: conversation.id,
    sender_user_id: teamUserId,
    sender_role: "client",
    body: SMOAC_WELCOME_HELP_ACK_BODY,
    is_read: false,
  });
  if (error) {
    console.warn("[SMOAC] Could not ack specialist help", error.message);
    return false;
  }

  await service
    .from("inquiry_conversations")
    .update({ last_message_at: now, updated_at: now })
    .eq("id", conversation.id);

  const specialistUserId =
    conversation.specialist_user_id ??
    (await resolveSpecialistUserId(service, conversation.specialist_id));
  await sendInquiryMessagePush({
    userId: specialistUserId,
    senderName: SMOAC_TEAM_DISPLAY_NAME,
    message: SMOAC_WELCOME_HELP_ACK_BODY,
    viewer: "specialist",
    conversationId: conversation.id,
  });

  return true;
}

async function emailSupportAboutWelcomeHelp(
  supabase: SupabaseClient,
  conversation: InquiryConversationRow,
  specialistUserId: string,
  message: string
): Promise<void> {
  const specialistEmail = await resolveSpecialistNotifyEmail(
    supabase,
    conversation.specialist_id,
    conversation.specialist_user_id ?? specialistUserId
  );
  const mail = buildSpecialistWelcomeHelpEmail({
    specialistName: conversation.specialist_name,
    specialistEmail,
    specialistId: conversation.specialist_id,
    message,
  });
  const sent = await sendOutboundEmail({
    to: mail.to,
    subject: mail.subject,
    text: mail.text,
    html: mail.html,
    kind: mail.kind,
    replyTo: mail.replyTo,
  });
  if (!sent.success) {
    console.warn("[SMOAC EMAIL] Specialist help notify failed", {
      specialistId: conversation.specialist_id,
    });
  }
}

/**
 * After a specialist writes in the SMOAC Team thread: confirm in-thread,
 * and email support with Reply-To set to the specialist.
 */
export async function handleSpecialistWelcomeHelpReply(input: {
  supabase: SupabaseClient;
  conversation: InquiryConversationRow;
  specialistUserId: string;
  message: string;
}): Promise<void> {
  if (!isSmoacWelcomeConversation(input.conversation)) return;

  try {
    await emailSupportAboutWelcomeHelp(
      input.supabase,
      input.conversation,
      input.specialistUserId,
      input.message
    );
  } catch (error) {
    console.warn("[SMOAC EMAIL] Specialist help notify failed", error);
  }

  const service = createSupabaseServiceClient();
  if (!service) {
    console.warn("[SMOAC] Specialist help ack skipped — service role missing");
    return;
  }

  try {
    await insertWelcomeHelpAck(service, input.conversation);
  } catch (error) {
    console.warn("[SMOAC] Could not ack specialist help", error);
  }
}
