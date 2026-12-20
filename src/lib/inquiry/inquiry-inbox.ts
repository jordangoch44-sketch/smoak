import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  InquiryConversationRow,
  InquiryMessageRow,
  InquiryThreadPayload,
} from "@/types/inquiry";
import type {
  SpecialistInquiryTurn,
  SpecialistLead,
} from "@/types/specialist-dashboard";
import {
  getMarketplaceAuthClient,
  isMarketplaceSupabaseActive,
} from "@/lib/auth/marketplace-auth";
import { requestInquiryAppBadgeSync } from "@/lib/push/inquiry-badge-client";
import { resolveSpecialistListingAvatar } from "@/lib/inquiry/inquiry-avatars";
import { annotateConsultationMessages } from "@/lib/consultation-request";
import { displayInquiryMessageBody } from "@/lib/inquiry/inquiry-message-body";
import {
  isDemoInquiryConversationId,
  isSmoacWelcomeConversationId,
} from "@/lib/inquiry/inquiry-paths";
import {
  getLocalInquiryRecord,
  listLocalInquiriesForClient,
  listLocalInquiriesForSpecialist,
  markLocalInquiryRead,
  findLocalWelcomeInquiry,
} from "@/lib/inquiry/inquiry-local-store";
import {
  isSmoacWelcomeConversation,
  smoacWelcomeAvatarUrl,
} from "@/lib/inquiry/smoac-welcome-thread";
import {
  labelForInquiryAction,
  isInquiryActionId,
  labelsForInquiryTopics,
} from "@/lib/inquiry-options";
import {
  clearInquiryMarkedUnread,
  importLocalInquiryInboxFlags,
  isNewInboxColumnError,
  noteNewInboxColumnsMissing,
  notifyInquiryInboxChanged,
} from "@/lib/inquiry/inquiry-inbox-state";
import { markSpecialistInquiryNotificationRead } from "@/lib/inquiry/specialist-inquiry-notifications";
import { isInquiryHidden, listHiddenInquiryIds } from "@/lib/inquiry/inquiry-hidden-store";
import {
  applySpecialistUnreadFlags,
  isInquiryFlaggedUnread,
  unflagInquiryUnread,
} from "@/lib/inquiry/inquiry-unread-flag-store";

export interface ClientInquiryListItem {
  id: string;
  specialist: string;
  specialistId: string;
  /** List subtitle — message preview or topics */
  preview: string;
  time: string;
  unread: boolean;
  actionLabel: string;
  topicLabels: string[];
  messagePreview: string;
  messageBody: string;
  avatarUrl: string;
}

function relativeTime(iso: string): string {
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return "";
  const diffMs = Date.now() - then;
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

function previewFromBody(body: string): string {
  const display = displayInquiryMessageBody(body);
  const lines = display
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
  return lines.join(" ").slice(0, 140);
}

function latestInquiryMessage(
  messages: InquiryMessageRow[]
): InquiryMessageRow | undefined {
  return messages.reduce<InquiryMessageRow | undefined>((best, message) => {
    if (!best || message.created_at >= best.created_at) return message;
    return best;
  }, undefined);
}

function replyTurnFromSender(
  role: InquiryMessageRow["sender_role"] | undefined
): SpecialistInquiryTurn {
  return role === "specialist" ? "theirs" : "yours";
}

function conversationToLead(
  conversation: InquiryConversationRow,
  options: {
    unread: boolean;
    latestBody?: string;
    replyTurn?: SpecialistInquiryTurn;
  }
): SpecialistLead {
  const action = isInquiryActionId(conversation.inquiry_action)
    ? labelForInquiryAction(conversation.inquiry_action)
    : conversation.inquiry_action;
  const topics = labelsForInquiryTopics(conversation.inquiry_topics);
  const topicBit = topics.length > 0 ? topics.slice(0, 2).join(", ") : action;
  const body = options.latestBody?.trim() || "";
  const fromSmoacTeam = isSmoacWelcomeConversation(conversation);
  const senderTurn = options.replyTurn ?? "yours";
  const replyTurn = fromSmoacTeam ? undefined : senderTurn;
  const preview = body ? previewFromBody(body) : "";
  const messagePreview = preview
    ? senderTurn === "theirs"
      ? `You: ${preview}`
      : preview
    : topicBit || "New inquiry";

  return {
    id: conversation.id,
    name: conversation.client_first_name || "Client",
    intent: topicBit || "New inquiry",
    receivedAt: relativeTime(conversation.last_message_at),
    unread: options.unread,
    clientEmail: conversation.client_email || "",
    actionLabel: action,
    topicLabels: topics,
    replyTurn,
    messagePreview,
    messageBody: displayInquiryMessageBody(body),
    avatarUrl: isSmoacWelcomeConversation(conversation)
      ? smoacWelcomeAvatarUrl(conversation.client_avatar_url)
      : conversation.client_avatar_url?.trim() ?? "",
    clientUserId: conversation.client_user_id?.trim() ?? "",
  };
}

async function fetchSpecialistConversations(
  supabase: SupabaseClient,
  specialistId: string
): Promise<
  {
    conversation: InquiryConversationRow;
    unread: boolean;
    latestBody: string;
    replyTurn: SpecialistInquiryTurn;
  }[]
> {
  const query = supabase
    .from("inquiry_conversations")
    .select("*")
    .eq("specialist_id", specialistId)
    .order("last_message_at", { ascending: false })
    .limit(20);

  let { data, error } = await query.is("specialist_hidden_at", null);

  if (error && /42703|column.*does not exist|PGRST204/i.test(error.message)) {
    const retry = await supabase
      .from("inquiry_conversations")
      .select("*")
      .eq("specialist_id", specialistId)
      .order("last_message_at", { ascending: false })
      .limit(20);
    data = retry.data;
    error = retry.error;
  }

  if (error || !data) return [];

  const rows = (data as InquiryConversationRow[]).filter(
    (conversation) => !conversation.specialist_hidden_at
  );
  const results: {
    conversation: InquiryConversationRow;
    unread: boolean;
    latestBody: string;
    replyTurn: SpecialistInquiryTurn;
  }[] = [];

  for (const conversation of rows) {
    const [latestResult, unreadResult] = await Promise.all([
      supabase
        .from("inquiry_messages")
        .select("sender_role, body, created_at")
        .eq("conversation_id", conversation.id)
        .order("created_at", { ascending: false })
        .limit(1),
      supabase
        .from("inquiry_messages")
        .select("id")
        .eq("conversation_id", conversation.id)
        .eq("sender_role", "client")
        .eq("is_read", false)
        .limit(1),
    ]);

    const latest = (latestResult.data as InquiryMessageRow[] | null)?.[0];
    const unread =
      (unreadResult.data?.length ?? 0) > 0 ||
      Boolean(conversation.specialist_marked_unread_at);
    results.push({
      conversation,
      unread,
      latestBody: latest?.body ?? "",
      replyTurn: replyTurnFromSender(latest?.sender_role),
    });
  }

  return results;
}

function conversationToClientItem(
  conversation: InquiryConversationRow,
  options: { unread: boolean; latestBody?: string }
): ClientInquiryListItem {
  const action = isInquiryActionId(conversation.inquiry_action)
    ? labelForInquiryAction(conversation.inquiry_action)
    : conversation.inquiry_action;
  const topics = labelsForInquiryTopics(conversation.inquiry_topics);
  const body = options.latestBody?.trim() || "";
  const messagePreview = body
    ? previewFromBody(body)
    : topics.length > 0
      ? topics.slice(0, 3).join(" · ")
      : action;

  return {
    id: conversation.id,
    specialist: conversation.specialist_name || "Specialist",
    specialistId: conversation.specialist_id,
    preview: messagePreview,
    time: relativeTime(conversation.last_message_at),
    unread: options.unread,
    actionLabel: action,
    topicLabels: topics,
    messagePreview,
    messageBody: displayInquiryMessageBody(body),
    avatarUrl: resolveSpecialistListingAvatar(conversation.specialist_id),
  };
}

async function fetchClientConversations(
  supabase: SupabaseClient,
  clientUserId: string
): Promise<ClientInquiryListItem[]> {
  let { data, error } = await supabase
    .from("inquiry_conversations")
    .select("*")
    .eq("client_user_id", clientUserId)
    .is("client_hidden_at", null)
    .order("last_message_at", { ascending: false })
    .limit(20);

  if (error && isNewInboxColumnError(error.message)) {
    noteNewInboxColumnsMissing();
    const retry = await supabase
      .from("inquiry_conversations")
      .select("*")
      .eq("client_user_id", clientUserId)
      .order("last_message_at", { ascending: false })
      .limit(20);
    data = retry.data;
    error = retry.error;
  }

  if (error || !data) return [];

  const rows = (data as InquiryConversationRow[]).filter(
    (conversation) => !conversation.client_hidden_at
  );
  const results: ClientInquiryListItem[] = [];

  for (const conversation of rows) {
    const { data: messages } = await supabase
      .from("inquiry_messages")
      .select("is_read, sender_role, body, created_at")
      .eq("conversation_id", conversation.id)
      .order("created_at", { ascending: false })
      .limit(8);

    const list = (messages as InquiryMessageRow[] | null) ?? [];
    const latest = list[0];
    const unreadSpecialist =
      list.some((m) => m.sender_role === "specialist" && !m.is_read) ||
      Boolean(conversation.client_marked_unread_at);

    results.push(
      conversationToClientItem(conversation, {
        unread: unreadSpecialist,
        latestBody: latest?.body ?? "",
      })
    );
  }

  return results;
}

function threadFromRecord(
  conversation: InquiryConversationRow,
  messages: InquiryMessageRow[],
  canReply: boolean
): InquiryThreadPayload {
  const action = isInquiryActionId(conversation.inquiry_action)
    ? labelForInquiryAction(conversation.inquiry_action)
    : conversation.inquiry_action;
  return {
    conversationId: conversation.id,
    specialistId: conversation.specialist_id,
    specialistName: conversation.specialist_name || "Specialist",
    clientFirstName: conversation.client_first_name || "Client",
    clientAvatarUrl: conversation.client_avatar_url?.trim() ?? "",
    specialistAvatarUrl: resolveSpecialistListingAvatar(conversation.specialist_id),
    actionLabel: action,
    topicLabels: labelsForInquiryTopics(conversation.inquiry_topics),
    messages: annotateConsultationMessages(
      messages.map((message) => ({
        id: message.id,
        senderRole: message.sender_role,
        body: message.body,
        createdAt: message.created_at,
        readByClient:
          message.sender_role === "specialist" && message.is_read === true,
        readAt:
          message.sender_role === "specialist" &&
          message.is_read === true &&
          message.read_at
            ? message.read_at
            : undefined,
      }))
    ).map((message) => ({
      ...message,
      body: displayInquiryMessageBody(message.body),
    })),
    canReply,
  };
}

export function threadFromDemoLead(lead: SpecialistLead): InquiryThreadPayload {
  return {
    conversationId: lead.id,
    specialistId: "",
    specialistName: "You",
    clientFirstName: lead.name,
    clientAvatarUrl: lead.avatarUrl,
    specialistAvatarUrl: "",
    actionLabel: lead.actionLabel,
    topicLabels: lead.topicLabels,
    messages: lead.messageBody
      ? [
          {
            id: `${lead.id}-msg`,
            senderRole: "client",
            body: displayInquiryMessageBody(lead.messageBody),
            createdAt: new Date().toISOString(),
          },
        ]
      : [],
    canReply: false,
  };
}

export async function loadInquiryThread(
  conversationId: string
): Promise<InquiryThreadPayload | null> {
  if (!conversationId || isDemoInquiryConversationId(conversationId)) {
    return null;
  }

  if (!isMarketplaceSupabaseActive()) {
    const record = getLocalInquiryRecord(conversationId);
    if (!record) return null;
    return threadFromRecord(record.conversation, record.messages, true);
  }

  const supabase = getMarketplaceAuthClient();
  if (!supabase) {
    const record = getLocalInquiryRecord(conversationId);
    if (!record) return null;
    return threadFromRecord(record.conversation, record.messages, true);
  }

  const { data: conversation, error } = await supabase
    .from("inquiry_conversations")
    .select("*")
    .eq("id", conversationId)
    .maybeSingle();

  if (error || !conversation) {
    const record = getLocalInquiryRecord(conversationId);
    if (!record) return null;
    return threadFromRecord(record.conversation, record.messages, true);
  }

  const { data: messages } = await supabase
    .from("inquiry_messages")
    .select("*")
    .eq("conversation_id", conversationId)
    .order("created_at", { ascending: true });

  return threadFromRecord(
    conversation as InquiryConversationRow,
    (messages as InquiryMessageRow[] | null) ?? [],
    true
  );
}

export async function loadSpecialistInquiryLeads(
  specialistId: string | null | undefined
): Promise<SpecialistLead[]> {
  if (!specialistId) return [];

  if (!isMarketplaceSupabaseActive()) {
    return listLocalInquiriesForSpecialist(specialistId)
      .filter((record) => !record.conversation.specialist_hidden_at)
      .filter((record) => !isInquiryHidden(specialistId, record.conversation.id))
      .map((record) => {
      const latest = latestInquiryMessage(record.messages);
      return conversationToLead(record.conversation, {
        unread: applySpecialistUnreadFlags(
          specialistId,
          record.messages.some(
            (m) => m.sender_role === "client" && !m.is_read
          ) || Boolean(record.conversation.specialist_marked_unread_at),
          record.conversation.id
        ),
        latestBody: latest?.body,
        replyTurn: replyTurnFromSender(latest?.sender_role),
      });
    });
  }

  await importLocalInquiryInboxFlags("specialist", specialistId);

  const supabase = getMarketplaceAuthClient();
  if (!supabase) return [];
  const hidden = new Set(listHiddenInquiryIds(specialistId));
  const rows = await fetchSpecialistConversations(supabase, specialistId);
  const leads = rows
    .filter(({ conversation }) => !hidden.has(conversation.id))
    .map(({ conversation, unread, latestBody, replyTurn }) =>
      conversationToLead(conversation, {
        unread: applySpecialistUnreadFlags(specialistId, unread, conversation.id),
        latestBody,
        replyTurn,
      })
    );

  const hasRemoteWelcome = rows.some(({ conversation }) =>
    isSmoacWelcomeConversation(conversation)
  );
  if (!hasRemoteWelcome) {
    const localWelcome = findLocalWelcomeInquiry(specialistId);
    if (
      localWelcome &&
      !localWelcome.conversation.specialist_hidden_at &&
      !hidden.has(localWelcome.conversation.id)
    ) {
      const latest = latestInquiryMessage(localWelcome.messages);
      leads.unshift(
        conversationToLead(localWelcome.conversation, {
          unread: applySpecialistUnreadFlags(
            specialistId,
            localWelcome.messages.some(
              (m) => m.sender_role === "client" && !m.is_read
            ),
            localWelcome.conversation.id
          ),
          latestBody: latest?.body,
          replyTurn: replyTurnFromSender(latest?.sender_role),
        })
      );
    }
  }

  return leads;
}

let messageReadAtMissing = false;

function isMissingReadAtColumn(error: { message?: string; code?: string } | null): boolean {
  if (!error) return false;
  const message = `${error.code ?? ""} ${error.message ?? ""}`;
  return /read_at/i.test(message) && /42703|PGRST204|schema cache|does not exist/i.test(message);
}

/** Mark the other party's unread messages read, and stamp when that happened. */
async function markCounterpartMessagesRead(
  supabase: SupabaseClient,
  conversationId: string,
  counterpart: "client" | "specialist"
) {
  const now = new Date().toISOString();
  const run = (includeReadAt: boolean) =>
    supabase
      .from("inquiry_messages")
      .update(includeReadAt ? { is_read: true, read_at: now } : { is_read: true })
      .eq("conversation_id", conversationId)
      .eq("sender_role", counterpart)
      .eq("is_read", false)
      .select("id");

  if (messageReadAtMissing) return run(false);

  const result = await run(true);
  if (!isMissingReadAtColumn(result.error)) return result;
  messageReadAtMissing = true;
  return run(false);
}

export async function markInquiryThreadRead(
  conversationId: string,
  readerRole: "client" | "specialist"
): Promise<boolean> {
  const counterpart = readerRole === "client" ? "specialist" : "client";

  if (
    !isMarketplaceSupabaseActive() ||
    isDemoInquiryConversationId(conversationId) ||
    isSmoacWelcomeConversationId(conversationId)
  ) {
    const changed = markLocalInquiryRead(conversationId, readerRole);
    requestInquiryAppBadgeSync();
    if (changed) notifyInquiryInboxChanged();
    return changed;
  }

  const supabase = getMarketplaceAuthClient();
  if (!supabase) return false;

  const [messageResult, clearedStamp] = await Promise.all([
    markCounterpartMessagesRead(supabase, conversationId, counterpart),
    clearInquiryMarkedUnread(readerRole, conversationId),
  ]);
  const changed = (messageResult.data?.length ?? 0) > 0 || clearedStamp;
  requestInquiryAppBadgeSync();
  if (changed) notifyInquiryInboxChanged();
  return changed;
}

export async function markSpecialistInquiryRead(
  specialistId: string,
  conversationId: string
): Promise<void> {
  const hadLocalFlag = isInquiryFlaggedUnread(specialistId, conversationId);
  unflagInquiryUnread(specialistId, conversationId);
  markSpecialistInquiryNotificationRead(specialistId, conversationId);
  const changed = await markInquiryThreadRead(conversationId, "specialist");
  if (hadLocalFlag && !changed) notifyInquiryInboxChanged();
}

function decorateClientInquiryItems(
  clientUserId: string,
  items: ClientInquiryListItem[]
): ClientInquiryListItem[] {
  const hidden = new Set(listHiddenInquiryIds(clientUserId));
  return items
    .filter((item) => !hidden.has(item.id))
    .map((item) => ({
      ...item,
      unread: applySpecialistUnreadFlags(clientUserId, item.unread, item.id),
    }));
}

export async function loadClientInquiryMessages(
  clientUserId: string | null | undefined
): Promise<ClientInquiryListItem[]> {
  if (!clientUserId) return [];

  if (!isMarketplaceSupabaseActive()) {
    return decorateClientInquiryItems(
      clientUserId,
      listLocalInquiriesForClient(clientUserId).map((record) => {
        const latest = [...record.messages].reverse()[0];
        return conversationToClientItem(record.conversation, {
          unread:
            record.messages.some(
              (m) => m.sender_role === "specialist" && !m.is_read
            ) || Boolean(record.conversation.client_marked_unread_at),
          latestBody: latest?.body,
        });
      })
    );
  }

  await importLocalInquiryInboxFlags("client", clientUserId);

  const supabase = getMarketplaceAuthClient();
  if (!supabase) return [];
  return decorateClientInquiryItems(
    clientUserId,
    await fetchClientConversations(supabase, clientUserId)
  );
}
