"use client";

import type { ReactNode } from "react";
import type { SpecialistLead } from "@/types/specialist-dashboard";
import { InquiryInboxPanel } from "@/components/inquiry/InquiryInboxPanel";
import { isDemoInquiryConversationId } from "@/lib/inquiry/inquiry-paths";

interface SpecialistInquiriesInboxProps {
  leads: SpecialistLead[];
  loading?: boolean;
  senderUserId: string;
  onOpenLead?: (lead: SpecialistLead) => void;
  initialConversationId?: string | null;
  onCloseThread?: () => void;
  onHideLead?: (id: string) => void | Promise<void>;
  onMarkRead?: (ids: string[]) => void | Promise<void>;
  onMarkUnread?: (ids: string[]) => void | Promise<void>;
  bodyOverlay?: ReactNode;
}

export function SpecialistInquiriesInbox({
  leads,
  loading = false,
  senderUserId,
  onOpenLead,
  initialConversationId,
  onCloseThread,
  onHideLead,
  onMarkRead,
  onMarkUnread,
  bodyOverlay,
}: SpecialistInquiriesInboxProps) {
  const demoLeads = leads.filter((lead) => isDemoInquiryConversationId(lead.id));

  return (
    <div id="specialist-inquiries" className="specialist-inquiries-page">
      <InquiryInboxPanel
        viewer="specialist"
        senderUserId={senderUserId}
        loading={loading && leads.length === 0}
        variant="tab"
        listTitle="Inquiries"
        initialConversationId={initialConversationId}
        emptyMessage="No inquiries yet. When a client contacts you, their conversation shows up here."
        demoLeads={demoLeads}
        previewLeads={leads}
        bodyOverlay={bodyOverlay}
        onCloseThread={onCloseThread}
        onHideConversation={onHideLead}
        onMarkConversationsRead={onMarkRead}
        onMarkConversationsUnread={onMarkUnread}
        onOpenConversation={(id) => {
          const lead = leads.find((item) => item.id === id);
          if (lead) onOpenLead?.(lead);
        }}
        rows={leads.map((lead) => ({
          id: lead.id,
          name: lead.name,
          avatarUrl: lead.avatarUrl,
          preview: lead.messagePreview || lead.intent,
          time: lead.receivedAt,
          unread: lead.unread,
          topicLabels: lead.topicLabels,
          turn: lead.replyTurn,
        }))}
      />
    </div>
  );
}
