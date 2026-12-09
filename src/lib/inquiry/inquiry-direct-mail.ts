import { inquiryDirectMailto } from "@/lib/email/inquiry-email-service";
import { inquiryThreadHref } from "@/lib/inquiry/inquiry-paths";
import {
  resolveSpecialistNotifyEmail,
  resolveSpecialistUserId,
} from "@/lib/specialist-notify-email";
import { createSupabaseServiceClient } from "@/lib/supabase/service";
import type { InquiryConversationRow } from "@/types/inquiry";

export type InquiryDirectMailTarget = "client" | "specialist";

export function parseInquiryDirectMailTarget(
  value: string | undefined
): InquiryDirectMailTarget | null {
  if (value === "client" || value === "specialist") return value;
  return null;
}

export interface InquiryDirectMailLaunch {
  recipientName: string;
  mailto: string;
  threadHref: string;
  label: string;
}

/** Resolve the SMOAC account email for the person the draft should address. */
export async function loadInquiryDirectMail(
  conversationId: string,
  target: InquiryDirectMailTarget
): Promise<InquiryDirectMailLaunch | null> {
  const service = createSupabaseServiceClient();
  const id = conversationId.trim();
  if (!service || !id) return null;

  const { data } = await service
    .from("inquiry_conversations")
    .select(
      "id, specialist_id, specialist_user_id, specialist_name, client_first_name, client_email"
    )
    .eq("id", id)
    .maybeSingle();
  if (!data) return null;
  const row = data as Pick<
    InquiryConversationRow,
    | "id"
    | "specialist_id"
    | "specialist_user_id"
    | "specialist_name"
    | "client_first_name"
    | "client_email"
  >;

  if (target === "client") {
    const recipientName = row.client_first_name.trim() || "the client";
    const mailto = inquiryDirectMailto(row.client_email, recipientName);
    if (!mailto) return null;
    return {
      recipientName,
      mailto,
      threadHref: inquiryThreadHref("specialist", row.id),
      label: "Email client directly",
    };
  }

  const specialistUserId =
    row.specialist_user_id ??
    (await resolveSpecialistUserId(service, row.specialist_id));
  const email = await resolveSpecialistNotifyEmail(
    service,
    row.specialist_id,
    specialistUserId
  );
  const recipientName = row.specialist_name.trim() || "the specialist";
  const mailto = inquiryDirectMailto(email ?? "", recipientName);
  if (!mailto) return null;
  return {
    recipientName,
    mailto,
    threadHref: inquiryThreadHref("client", row.id),
    label: "Email specialist directly",
  };
}
