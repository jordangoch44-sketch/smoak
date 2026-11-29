import type { SupabaseClient } from "@supabase/supabase-js";
import { displayInquiryMessageBody } from "@/lib/inquiry/inquiry-message-body";
import { inquiryThreadHref } from "@/lib/inquiry/inquiry-paths";
import { createSupabaseServiceClient } from "@/lib/supabase/service";
import { resolveSpecialistUserId } from "@/lib/specialist-notify-email";
import { sendUserPush } from "@/lib/push/send-user-push";

type InquiryBadgeRole = "client" | "specialist";

function idsFromRows(rows: { id?: unknown }[] | null): string[] {
  return (rows ?? [])
    .map((row) => (typeof row.id === "string" ? row.id : ""))
    .filter(Boolean);
}

function markedUnreadIds(
  rows: { id?: unknown; marked?: unknown }[] | null
): string[] {
  return (rows ?? [])
    .filter((row) => typeof row.marked === "string" && row.marked.trim())
    .map((row) => (typeof row.id === "string" ? row.id : ""))
    .filter(Boolean);
}

/** Conversations that still have an unread counterpart message. */
async function countUnreadThreads(
  service: NonNullable<ReturnType<typeof createSupabaseServiceClient>>,
  conversationIds: string[],
  senderRole: "client" | "specialist"
): Promise<Set<string>> {
  if (conversationIds.length === 0) return new Set();
  const { data: messages } = await service
    .from("inquiry_messages")
    .select("conversation_id")
    .in("conversation_id", conversationIds)
    .eq("sender_role", senderRole)
    .eq("is_read", false);
  return new Set(
    (messages ?? [])
      .map((row) =>
        typeof row.conversation_id === "string" ? row.conversation_id : ""
      )
      .filter(Boolean)
  );
}

/** Unread inquiry threads for the home-screen badge. */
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

  const { data: conversations, error } = await service
    .from("inquiry_conversations")
    .select("id, specialist_marked_unread_at")
    .eq("specialist_id", specialistId)
    .is("specialist_hidden_at", null);

  const rows = error
    ? (
        await service
          .from("inquiry_conversations")
          .select("id")
          .eq("specialist_id", specialistId)
          .is("specialist_hidden_at", null)
      ).data
    : conversations;
  const ids = idsFromRows(rows);
  if (ids.length === 0) return 0;

  const marked = error
    ? []
    : markedUnreadIds(
        (conversations ?? []).map((row) => ({
          id: row.id,
          marked: row.specialist_marked_unread_at,
        }))
      );
  const unread = await countUnreadThreads(service, ids, "client");
  for (const id of marked) unread.add(id);
  return unread.size;
}

/** Unread specialist replies in the client's inquiry inbox. */
export async function countUnreadClientInquiries(userId: string): Promise<number> {
  const service = createSupabaseServiceClient();
  if (!service || !userId.trim()) return 0;

  const { data: conversations, error } = await service
    .from("inquiry_conversations")
    .select("id, client_marked_unread_at")
    .eq("client_user_id", userId)
    .is("client_hidden_at", null);

  const rows = error
    ? (
        await service
          .from("inquiry_conversations")
          .select("id")
          .eq("client_user_id", userId)
          .is("client_hidden_at", null)
      ).data
    : conversations;
  const ids = idsFromRows(rows);
  if (ids.length === 0) return 0;

  const marked = error
    ? []
    : markedUnreadIds(
        (conversations ?? []).map((row) => ({
          id: row.id,
          marked: row.client_marked_unread_at,
        }))
      );
  const unread = await countUnreadThreads(service, ids, "specialist");
  for (const id of marked) unread.add(id);
  return unread.size;
}

export async function countUnreadInquiryInbox(
  userId: string,
  role: InquiryBadgeRole
): Promise<number> {
  return role === "specialist"
    ? countUnreadSpecialistInquiries(userId)
    : countUnreadClientInquiries(userId);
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
  const badge =
    typeof input.badge === "number"
      ? input.badge
      : await countUnreadInquiryInbox(userId, input.viewer);
  await sendUserPush({
    userId,
    title: input.title?.trim() || "New message",
    body: preview ? `${sender}: ${preview}` : `${sender} sent you a message`,
    path: inquiryThreadHref(input.viewer, input.conversationId),
    collapseId: input.conversationId,
  });
  await sendUserPush({
    userId,
    title: "badge",
    body: "badge",
    path: "/",
    collapseId: "inquiry-badge",
    badge,
    badgeOnly: true,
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
export async function syncInquiryAppBadge(
  userId: string,
  role: InquiryBadgeRole
): Promise<void> {
  const badge = await countUnreadInquiryInbox(userId, role);
  await sendUserPush({
    userId,
    title: "badge",
    body: "badge",
    path: "/",
    collapseId: "inquiry-badge",
    badge,
    badgeOnly: true,
  });
}

export async function syncSpecialistInquiryAppBadge(userId: string): Promise<void> {
  await syncInquiryAppBadge(userId, "specialist");
}
