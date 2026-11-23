import type { SupabaseClient } from "@supabase/supabase-js";
import { displayInquiryMessageBody } from "@/lib/inquiry/inquiry-message-body";
import { inquiryThreadHref } from "@/lib/inquiry/inquiry-paths";
import { createSupabaseServiceClient } from "@/lib/supabase/service";
import { resolveSpecialistUserId } from "@/lib/specialist-notify-email";
import { sendUserPush } from "@/lib/push/send-user-push";

/** Unread client inquiries for the specialist's home-screen badge. */
export async function countUnreadSpecialistInquiries(
  userId: string
): Promise<number> {
  const service = createSupabaseServiceClient();
  if (!service || !userId.trim()) return 0;

  const [{ data: listing }, { data: application }] = await Promise.all([
    service.from("specialist_profiles").select("id").eq("user_id", userId).maybeSingle(),
    service
      .from("specialist_applications")
      .select("id")
      .eq("user_id", userId)
      .maybeSingle(),
  ]);
  const specialistId =
    (typeof listing?.id === "string" && listing.id) ||
    (typeof application?.id === "string" && application.id) ||
    "";
  if (!specialistId) return 0;

  const { data: conversations } = await service
    .from("inquiry_conversations")
    .select("id")
    .eq("specialist_id", specialistId)
    .is("specialist_hidden_at", null);

  const ids = (conversations ?? [])
    .map((row) => (typeof row.id === "string" ? row.id : ""))
    .filter(Boolean);
  if (ids.length === 0) return 0;

  const { data: messages } = await service
    .from("inquiry_messages")
    .select("conversation_id")
    .in("conversation_id", ids)
    .eq("sender_role", "client")
    .eq("is_read", false);

  return new Set(
    (messages ?? [])
      .map((row) =>
        typeof row.conversation_id === "string" ? row.conversation_id : ""
      )
      .filter(Boolean)
  ).size;
}

export async function sendInquiryMessagePush(input: {
  userId: string | null | undefined;
  senderName: string;
  message: string;
  viewer: "client" | "specialist";
  conversationId: string;
  title?: string;
  badge?: number;
}): Promise<void> {
  const userId = input.userId?.trim() ?? "";
  if (!userId) return;
  const sender = input.senderName.trim() || "Someone";
  const preview = displayInquiryMessageBody(input.message)
    .replace(/\s+/g, " ")
    .trim();
  await sendUserPush({
    userId,
    title: input.title?.trim() || "New message",
    body: preview ? `${sender}: ${preview}` : `${sender} sent you a message`,
    path: inquiryThreadHref(input.viewer, input.conversationId),
    collapseId: input.conversationId,
    badge: input.badge,
  });
}

/** New inquiry: the specialist's account receives the alert. */
export async function sendNewInquiryPush(
  supabase: SupabaseClient,
  input: {
    specialistId: string;
    senderName: string;
    message: string;
    conversationId: string;
    title?: string;
  }
): Promise<void> {
  const userId = await resolveSpecialistUserId(supabase, input.specialistId);
  const unread = userId ? await countUnreadSpecialistInquiries(userId) : 1;
  await sendInquiryMessagePush({
    userId,
    senderName: input.senderName,
    message: input.message,
    viewer: "specialist",
    conversationId: input.conversationId,
    title: input.title?.trim() || "New inquiry",
    badge: Math.max(unread, 1),
  });
}

/** Match the home-screen count to unread inquiries. No banner or sound. */
export async function syncSpecialistInquiryAppBadge(userId: string): Promise<void> {
  const badge = await countUnreadSpecialistInquiries(userId);
  await sendUserPush({
    userId,
    title: "badge",
    body: "badge",
    path: "/",
    badge,
    badgeOnly: true,
  });
}
