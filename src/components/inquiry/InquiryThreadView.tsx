"use client";

import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import type { InquiryThreadMessage, InquiryThreadPayload } from "@/types/inquiry";
import {
  composeConsultationDecisionBody,
  composeConsultationProposalBody,
  composeConsultationProposalDecisionBody,
  formatConsultationDay,
  formatConsultationTime,
} from "@/lib/consultation-request";
import { INQUIRY_MESSAGE_MAX_LENGTH } from "@/lib/inquiry-options";
import { FastActivateButton } from "@/components/ui/FastActivateButton";
import { ChevronLeftIcon, SendIcon } from "@/components/ui/icons";
import { InquiryAvatar } from "./InquiryAvatar";
import { ConsultationAlternateTime } from "./ConsultationAlternateTime";
import { TrustActionSheet } from "@/components/trust/TrustActionSheet";
import { cn } from "@/lib/utils";

interface InquiryThreadViewProps {
  viewer: "client" | "specialist";
  thread: InquiryThreadPayload;
  sending?: boolean;
  error?: string | null;
  layout?: "card" | "page";
  onBack: () => void;
  onSend: (message: string) => void;
  trust?: {
    specialistId: string;
    conversationId: string;
    counterpartName: string;
  } | null;
  /** Extra control beside Report/Block (specialist “Add to roster”). */
  headerAction?: ReactNode;
}

const KEYBOARD_INSET_PX = 80;

/** iMessage-style: “Read” sits under the latest message you sent, once the client has opened the thread. */
function readReceiptMessageId(
  viewer: "client" | "specialist",
  messages: InquiryThreadMessage[]
): string | null {
  if (viewer !== "specialist") return null;
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index];
    if (message?.senderRole !== "specialist") continue;
    return message.readByClient ? message.id : null;
  }
  return null;
}

/** Visible slice of the screen while the keyboard is up. */
function readKeyboardFrame(): { open: boolean; top: number; height: number } {
  const viewport = window.visualViewport;
  const height = viewport?.height ?? window.innerHeight;
  const top = viewport?.offsetTop ?? 0;
  const inset = Math.max(0, window.innerHeight - height - top);
  if (inset <= KEYBOARD_INSET_PX) return { open: false, top: 0, height: 0 };
  return { open: true, top: Math.round(top), height: Math.round(height) };
}

function ConsultationDecision({
  viewer,
  canReply,
  sending,
  messageId,
  consultation,
  onSend,
}: {
  viewer: "client" | "specialist";
  canReply: boolean;
  sending: boolean;
  messageId: string;
  consultation: NonNullable<
    InquiryThreadPayload["messages"][number]["consultation"]
  >;
  onSend: (message: string) => void;
}) {
  const [pickingAlternate, setPickingAlternate] = useState(false);
  const proposalPending = consultation.proposal?.status === "pending";
  const proposedDay = consultation.proposal
    ? formatConsultationDay(consultation.proposal.date)
    : "";
  const proposedTime = consultation.proposal
    ? formatConsultationTime(consultation.proposal.time)
    : "";

  function decide(status: "accepted" | "declined") {
    const body = composeConsultationDecisionBody({
      status,
      aboutMessageId: messageId,
      type: consultation.type,
      date: consultation.date,
      time: consultation.time,
    });
    if (!body) return;
    onSend(body);
  }

  function decideProposal(status: "accepted" | "declined") {
    if (!consultation.proposal) return;
    const body = composeConsultationProposalDecisionBody({
      status,
      aboutMessageId: messageId,
      type: consultation.type,
      date: consultation.proposal.date,
      time: consultation.proposal.time,
    });
    if (!body) return;
    onSend(body);
  }

  if (consultation.status === "pending" && proposalPending && viewer === "client") {
    return (
      <div className="inquiry-thread__decision">
        <p className="inquiry-thread__decision-status inquiry-thread__decision-status--pending">
          <span className="inquiry-thread__pending-icon" aria-hidden />
          Pending Approval from Specialist
        </p>
        <p className="inquiry-thread__decision-note">
          {proposedDay && proposedTime
            ? `They proposed ${proposedDay} at ${proposedTime}.`
            : "They proposed a different time."}
        </p>
        {canReply ? (
          <div className="inquiry-thread__decision-actions">
            <FastActivateButton
              className="smoac-control inquiry-thread__decision-accept"
              disabled={sending}
              onActivate={() => decideProposal("accepted")}
            >
              Accept
            </FastActivateButton>
            <FastActivateButton
              className="smoac-control inquiry-thread__decision-decline"
              disabled={sending}
              onActivate={() => decideProposal("declined")}
            >
              Decline
            </FastActivateButton>
          </div>
        ) : null}
      </div>
    );
  }

  if (viewer === "specialist" && consultation.status === "pending" && canReply) {
    if (pickingAlternate) {
      return (
        <div className="inquiry-thread__decision">
          <ConsultationAlternateTime
            sending={sending}
            onCancel={() => setPickingAlternate(false)}
            onPropose={(date, time) => {
              const body = composeConsultationProposalBody({
                aboutMessageId: messageId,
                type: consultation.type,
                date,
                time,
              });
              if (!body) return;
              setPickingAlternate(false);
              onSend(body);
            }}
          />
        </div>
      );
    }

    return (
      <div className="inquiry-thread__decision">
        {proposalPending ? (
          <p className="inquiry-thread__decision-note">
            Waiting for the client to accept {proposedDay} at {proposedTime}.
          </p>
        ) : (
          <p className="inquiry-thread__decision-status inquiry-thread__decision-status--pending">
            <span className="inquiry-thread__pending-icon" aria-hidden />
            Pending Approval from Specialist
          </p>
        )}
        <div className="inquiry-thread__decision-actions">
          <FastActivateButton
            className="smoac-control inquiry-thread__decision-accept"
            disabled={sending}
            onActivate={() => decide("accepted")}
          >
            Approve
          </FastActivateButton>
          <FastActivateButton
            className="smoac-control inquiry-thread__decision-decline"
            disabled={sending}
            onActivate={() => decide("declined")}
          >
            Deny
          </FastActivateButton>
        </div>
        <FastActivateButton
          className="smoac-control inquiry-thread__decision-alternate"
          disabled={sending}
          onActivate={() => setPickingAlternate(true)}
        >
          Choose another time
        </FastActivateButton>
        <p className="inquiry-thread__decision-note">
          You can also send a message below.
        </p>
      </div>
    );
  }

  if (consultation.status === "pending") {
    return (
      <div className="inquiry-thread__decision">
        <p className="inquiry-thread__decision-status inquiry-thread__decision-status--pending">
          <span className="inquiry-thread__pending-icon" aria-hidden />
          Pending Approval from Specialist
        </p>
      </div>
    );
  }

  const accepted = consultation.status === "accepted";
  const agreedDay = formatConsultationDay(consultation.date);
  const agreedTime = formatConsultationTime(consultation.time);
  return (
    <div className="inquiry-thread__decision">
      <p
        className={cn(
          "inquiry-thread__decision-status",
          accepted
            ? "inquiry-thread__decision-status--accepted"
            : "inquiry-thread__decision-status--declined"
        )}
      >
        {accepted ? "Approved" : "Denied"}
      </p>
      {accepted && agreedDay && agreedTime ? (
        <p className="inquiry-thread__decision-note">
          {agreedDay} at {agreedTime}
        </p>
      ) : null}
      {viewer === "specialist" && accepted ? (
        <p className="inquiry-thread__decision-note">
          You can still message them with a phone number, a link, or where to meet.
        </p>
      ) : null}
    </div>
  );
}

function formatBubbleTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

function formatReadReceipt(iso: string | undefined): string {
  if (!iso) return "Read";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "Read";
  const time = formatBubbleTime(iso);
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);
  if (date >= startOfToday) return `Read ${time}`;
  const day = date.toLocaleDateString([], { month: "short", day: "numeric" });
  return `Read ${day}, ${time}`;
}

export function InquiryThreadView({
  viewer,
  thread,
  sending = false,
  error,
  layout = "card",
  onBack,
  onSend,
  trust = null,
  headerAction = null,
}: InquiryThreadViewProps) {
  const titleId = useId();
  const scrollerRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [draft, setDraft] = useState("");
  const [keyboardFrame, setKeyboardFrame] = useState({
    open: false,
    top: 0,
    height: 0,
  });
  const pinnedToBottomRef = useRef(true);
  const [trustMode, setTrustMode] = useState<"report" | "block" | null>(null);

  const counterpartName =
    viewer === "client" ? thread.specialistName : thread.clientFirstName;
  const counterpartAvatar =
    viewer === "client" ? thread.specialistAvatarUrl : thread.clientAvatarUrl;

  useEffect(() => {
    const node = scrollerRef.current;
    if (!node || !pinnedToBottomRef.current) return;
    node.scrollTop = node.scrollHeight;
  }, [thread.messages.length, sending]);

  useEffect(() => {
    if (layout !== "page") return;

    function syncKeyboardFrame() {
      const next = readKeyboardFrame();
      setKeyboardFrame((current) =>
        current.open === next.open &&
        current.top === next.top &&
        current.height === next.height
          ? current
          : next
      );
    }

    syncKeyboardFrame();
    window.visualViewport?.addEventListener("resize", syncKeyboardFrame);
    window.visualViewport?.addEventListener("scroll", syncKeyboardFrame);
    return () => {
      window.visualViewport?.removeEventListener("resize", syncKeyboardFrame);
      window.visualViewport?.removeEventListener("scroll", syncKeyboardFrame);
    };
  }, [layout]);

  useLayoutEffect(() => {
    if (!keyboardFrame.open) return;
    const node = scrollerRef.current;
    if (!node || !pinnedToBottomRef.current) return;
    node.scrollTop = node.scrollHeight;
  }, [keyboardFrame.open]);

  function resizeTextarea() {
    const node = textareaRef.current;
    if (!node) return;
    node.style.height = "auto";
    node.style.height = `${Math.min(node.scrollHeight, 120)}px`;
  }

  function submitDraft() {
    const next = draft.trim();
    if (!next || sending || !thread.canReply) return;
    onSend(next);
    setDraft("");
    requestAnimationFrame(() => {
      if (textareaRef.current) {
        textareaRef.current.style.height = "auto";
      }
    });
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    submitDraft();
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      submitDraft();
    }
  }

  const topicLine = thread.topicLabels.join(" · ");
  const readReceiptId = readReceiptMessageId(viewer, thread.messages);

  return (
    <>
    <div
      className={cn(
        "inquiry-thread",
        layout === "page" && "inquiry-thread--page",
        keyboardFrame.open && "inquiry-thread--keyboard"
      )}
      aria-labelledby={titleId}
    >
      <header className="inquiry-thread__header">
        <button
          type="button"
          className="smoac-control inquiry-thread__back"
          onClick={onBack}
          aria-label="Back to conversations"
        >
          <ChevronLeftIcon className="h-5 w-5" />
        </button>
        <InquiryAvatar
          name={counterpartName}
          src={counterpartAvatar}
          size="sm"
        />
        <div className="inquiry-thread__identity">
          <h3 id={titleId} className="inquiry-thread__name">
            {counterpartName}
          </h3>
          {thread.actionLabel || topicLine ? (
            <p className="inquiry-thread__meta">
              {[thread.actionLabel, topicLine].filter(Boolean).join(" · ")}
            </p>
          ) : null}
        </div>
        {headerAction}
        {trust ? (
          <div className="inquiry-thread__trust-row">
            <button
              type="button"
              className="inquiry-thread__trust"
              onClick={() => setTrustMode("report")}
            >
              Report
            </button>
            <button
              type="button"
              className="inquiry-thread__trust"
              onClick={() => setTrustMode("block")}
            >
              Block
            </button>
          </div>
        ) : null}
      </header>

      <div
        className="inquiry-thread__scroller"
        ref={scrollerRef}
        onScroll={(event) => {
          const node = event.currentTarget;
          pinnedToBottomRef.current =
            node.scrollHeight - node.scrollTop - node.clientHeight < 48;
        }}
      >
        {thread.messages.length === 0 ? (
          <p className="inquiry-thread__empty">No messages yet.</p>
        ) : (
          <ol className="inquiry-thread__messages">
            {thread.messages.map((message) => {
              const mine = message.senderRole === viewer;
              const showRead = message.id === readReceiptId;
              return (
                <li
                  key={message.id}
                  className={cn(
                    "inquiry-thread__row",
                    mine
                      ? "inquiry-thread__row--mine"
                      : "inquiry-thread__row--theirs"
                  )}
                >
                  {mine ? null : (
                    <InquiryAvatar
                      name={counterpartName}
                      src={counterpartAvatar}
                      size="sm"
                    />
                  )}
                  <div className="inquiry-thread__bubble-wrap">
                    <p
                      className={cn(
                        "inquiry-thread__bubble",
                        mine
                          ? "inquiry-thread__bubble--mine"
                          : "inquiry-thread__bubble--theirs"
                      )}
                    >
                      {message.body}
                    </p>
                    {message.consultation ? (
                      <ConsultationDecision
                        viewer={viewer}
                        canReply={thread.canReply}
                        sending={sending}
                        messageId={message.id}
                        consultation={message.consultation}
                        onSend={onSend}
                      />
                    ) : null}
                    <time
                      className="inquiry-thread__time"
                      dateTime={message.createdAt}
                    >
                      {formatBubbleTime(message.createdAt)}
                    </time>
                    {showRead ? (
                      <time
                        className="inquiry-thread__read"
                        dateTime={message.readAt}
                      >
                        {formatReadReceipt(message.readAt)}
                      </time>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </div>

      {thread.canReply ? (
        <form className="inquiry-thread__composer" onSubmit={handleSubmit}>
          {error ? <p className="inquiry-thread__error">{error}</p> : null}
          <div className="inquiry-thread__composer-row">
            <textarea
              ref={textareaRef}
              className="inquiry-thread__input"
              rows={1}
              value={draft}
              maxLength={INQUIRY_MESSAGE_MAX_LENGTH}
              placeholder="Message"
              aria-label="Message"
              disabled={sending}
              onChange={(event) => {
                setDraft(event.target.value);
                resizeTextarea();
              }}
              onKeyDown={handleKeyDown}
            />
            <button
              type="submit"
              className="smoac-control inquiry-thread__send"
              disabled={sending || !draft.trim()}
              aria-label="Send"
            >
              <SendIcon className="h-4 w-4" />
            </button>
          </div>
        </form>
      ) : (
        <p className="inquiry-thread__readonly">Demo conversation — replies send on live accounts.</p>
      )}
    </div>
    {trust && trustMode ? (
      <TrustActionSheet
        mode={trustMode}
        surface="thread"
        specialistId={trust.specialistId}
        conversationId={trust.conversationId}
        counterpartName={trust.counterpartName}
        onClose={() => setTrustMode(null)}
      />
    ) : null}
    </>
  );
}
