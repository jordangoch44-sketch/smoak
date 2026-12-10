import type { SupabaseClient } from "@supabase/supabase-js";
import {
  buildSpecialistListAnalytics,
  specialistListAnalyticsWindowDays,
  type SpecialistListAnalyticsIdentity,
  type SpecialistListAnalyticsInquiry,
  type SpecialistListAnalyticsRow,
  type SpecialistListAnalyticsVisit,
  type SpecialistListAnalyticsWindow,
} from "@/lib/admin-specialist-list-analytics";

const PAGE_SIZE = 1000;
const MAX_ROWS = 20000;

interface ProfileRow {
  id: string;
  display_name: string | null;
  city: string | null;
  profile_data: unknown;
}

interface VisitRow {
  path: string | null;
  occurred_at: string;
}

interface MessageRow {
  conversation_id: string;
  created_at: string;
  sender_role: string | null;
  inquiry_action: string | null;
}

interface ConversationRow {
  id: string;
  specialist_id: string | null;
}

function identityFromProfile(row: ProfileRow): SpecialistListAnalyticsIdentity {
  const data =
    row.profile_data && typeof row.profile_data === "object"
      ? (row.profile_data as Record<string, unknown>)
      : {};
  const slug = typeof data.slug === "string" ? data.slug : null;
  const nameFromData = typeof data.name === "string" ? data.name.trim() : "";
  const cityFromData = typeof data.city === "string" ? data.city.trim() : "";
  return {
    id: row.id,
    name: nameFromData || row.display_name?.trim() || "Specialist",
    slug,
    city: cityFromData || row.city || null,
  };
}

async function fetchPages<T>(
  load: (
    from: number,
    to: number
  ) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>
): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; from < MAX_ROWS; from += PAGE_SIZE) {
    const { data, error } = await load(from, from + PAGE_SIZE - 1);
    if (error) throw new Error(error.message);
    const page = data ?? [];
    rows.push(...page);
    if (page.length < PAGE_SIZE) break;
  }
  return rows;
}

async function loadProfiles(
  supabase: SupabaseClient
): Promise<SpecialistListAnalyticsIdentity[]> {
  const rows = await fetchPages<ProfileRow>((from, to) =>
    supabase
      .from("specialist_profiles")
      .select("id, display_name, city, profile_data")
      .order("id", { ascending: true })
      .range(from, to)
  );
  return rows
    .filter((row) => typeof row.id === "string" && row.id.trim())
    .map(identityFromProfile);
}

async function loadVisits(
  supabase: SupabaseClient,
  sinceIso: string
): Promise<SpecialistListAnalyticsVisit[]> {
  const rows = await fetchPages<VisitRow>((from, to) =>
    supabase
      .from("site_visits")
      .select("path, occurred_at")
      .like("path", "/trainers/%")
      .gte("occurred_at", sinceIso)
      .order("occurred_at", { ascending: true })
      .range(from, to)
  );
  return rows
    .filter((row) => typeof row.path === "string" && row.path && row.occurred_at)
    .map((row) => ({
      path: row.path as string,
      occurredAt: row.occurred_at,
    }));
}

/**
 * Successful profile-form submits only. Inbox replies omit inquiry_action,
 * and a repeated submit inside the idempotency window does not insert again.
 */
async function loadSubmittedInquiries(
  supabase: SupabaseClient,
  sinceIso: string
): Promise<SpecialistListAnalyticsInquiry[]> {
  const messages = await fetchPages<MessageRow>((from, to) =>
    supabase
      .from("inquiry_messages")
      .select("conversation_id, created_at, sender_role, inquiry_action")
      .eq("sender_role", "client")
      .not("inquiry_action", "is", null)
      .gte("created_at", sinceIso)
      .order("created_at", { ascending: true })
      .range(from, to)
  );

  const conversationIds = [
    ...new Set(
      messages
        .map((row) => row.conversation_id)
        .filter((id) => typeof id === "string" && id)
    ),
  ];
  const specialistByConversation = new Map<string, string>();
  for (let index = 0; index < conversationIds.length; index += 200) {
    const chunk = conversationIds.slice(index, index + 200);
    const { data, error } = await supabase
      .from("inquiry_conversations")
      .select("id, specialist_id")
      .in("id", chunk);
    if (error) throw new Error(error.message);
    for (const row of (data ?? []) as ConversationRow[]) {
      const specialistId = row.specialist_id?.trim() ?? "";
      if (row.id && specialistId) specialistByConversation.set(row.id, specialistId);
    }
  }

  const inquiries: SpecialistListAnalyticsInquiry[] = [];
  for (const message of messages) {
    const action = message.inquiry_action?.trim() ?? "";
    if (!action || message.sender_role !== "client") continue;
    const specialistId = specialistByConversation.get(message.conversation_id);
    if (!specialistId || !message.created_at) continue;
    inquiries.push({
      specialistId,
      occurredAt: message.created_at,
    });
  }
  return inquiries;
}

export async function loadSpecialistListAnalytics(
  supabase: SupabaseClient,
  window: SpecialistListAnalyticsWindow,
  now = new Date()
): Promise<SpecialistListAnalyticsRow[]> {
  const sinceIso = new Date(
    now.getTime() - specialistListAnalyticsWindowDays(window) * 24 * 60 * 60 * 1000
  ).toISOString();
  const [specialists, visits, inquiries] = await Promise.all([
    loadProfiles(supabase),
    loadVisits(supabase, sinceIso),
    loadSubmittedInquiries(supabase, sinceIso),
  ]);
  return buildSpecialistListAnalytics({
    specialists,
    visits,
    inquiries,
    window,
    now,
  });
}
