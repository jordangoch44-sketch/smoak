"use client";

import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import type {
  InquiryThreadMessage,
  InquiryThreadPayload,
} from "@/types/inquiry";
import type { SpecialistLead } from "@/types/specialist-dashboard";
import {
  loadInquiryThread,
  markInquiryThreadRead,
  threadFromDemoLead,
} from "@/lib/inquiry/inquiry-inbox";
import {
  fetchInquiryClientPreview,
  previewFromLead,
  type InquiryClientPreview,
} from "@/lib/inquiry/inquiry-client-preview";
import { isDemoInquiryConversationId } from "@/lib/inquiry/inquiry-paths";
import {
  isSmoacTeamInquiryLead,
  smoacTeamClientPreview,
} from "@/lib/inquiry/smoac-welcome-thread";
import { isPersistableInquiryId } from "@/lib/inquiry/inquiry-inbox-state";
import {
  parseConsultationDecision,
  parseConsultationProposal,
  parseConsultationProposalDecision,
} from "@/lib/consultation-request";
import { displayInquiryMessageBody } from "@/lib/inquiry/inquiry-message-body";
import { submitInquiryReply } from "@/lib/inquiry/inquiry-submit";
import { lockOverlayDocumentScroll } from "@/lib/lock-overlay-scroll";
import { PageWaitState } from "@/components/brand/PageWaitState";
import { DashboardEmptyState } from "@/components/dashboard/shared";
import { FastActivateButton } from "@/components/ui/FastActivateButton";
import { ChevronLeftIcon } from "@/components/ui/icons";
import {
  InquiryConversationList,
  type InquiryInboxRow,
} from "./InquiryConversationList";
import {
  InquiryClientPreviewModal,
  InquiryDeleteConfirmModal,
} from "./InquiryClientPreviewModal";
import { InquiryThreadView } from "./InquiryThreadView";
import "@/styles/inquiry.css";
import "@/styles/inquiry-thread.css";

const INQUIRY_LOADING_ROWS = [0, 1, 2, 3, 4, 5, 6];

function InquiryInboxLoading() {
  return (
    <ul
      className="inquiry-inbox-list inquiry-inbox-loading"
      aria-busy="true"
      aria-label="Loading inquiries"
    >
      {INQUIRY_LOADING_ROWS.map((row) => (
        <li key={row} aria-hidden>
          <div className="inquiry-inbox-row inquiry-inbox-row--loading">
            <span className="inquiry-inbox-loading__avatar" />
            <span className="inquiry-inbox-loading__copy">
              <span className="inquiry-inbox-loading__line inquiry-inbox-loading__line--name" />
              <span className="inquiry-inbox-loading__line inquiry-inbox-loading__line--preview" />
            </span>
            <span className="inquiry-inbox-loading__time" />
          </div>
        </li>
      ))}
    </ul>
  );
}

function isTypingField(target: EventTarget | null): boolean {
  if (target instanceof HTMLTextAreaElement) return !target.disabled && !target.readOnly;
  if (target instanceof HTMLInputElement) {
    return (
      target.type !== "button" &&
      target.type !== "checkbox" &&
      target.type !== "radio" &&
      !target.disabled &&
      !target.readOnly
    );
  }
  return false;
}

const PAGE_LOCK_CLASS = "inquiry-inbox-open";
/** List stays on screen with the bottom bar. A thread uses PAGE_LOCK_CLASS. */
const TAB_LOCK_CLASS = "inquiry-inbox-tab-open";

interface InquiryInboxPanelProps {
  viewer: "client" | "specialist";
  senderUserId: string;
  rows: InquiryInboxRow[];
  /** True while the first inbox fetch is still in flight and the list is empty. */
  loading?: boolean;
  initialConversationId?: string | null;
  emptyMessage: string;
  emptyActionHref?: string;
  emptyActionLabel?: string;
  /** Used to seed demo threads that are not in the inquiry tables */
  demoLeads?: SpecialistLead[];
  /** All specialist leads — demo fallback for client preview / hide */
  previewLeads?: SpecialistLead[];
  onOpenConversation?: (id: string) => void;
  onCloseThread?: () => void;
  onHideConversation?: (id: string) => void | Promise<void>;
  onMarkConversationsRead?: (ids: string[]) => void | Promise<void>;
  onMarkConversationsUnread?: (ids: string[]) => void | Promise<void>;
  /** Leave the full-page inquiries overlay (client messages). */
  onExitPage?: () => void;
  /**
   * `page` — full-viewport overlay with a back arrow (client messages).
   * `tab` — specialist Inquiries tab. The bottom bar stays on the list.
   * `embedded` — same chrome, inline under client dashboard tabs.
   */
  variant?: "card" | "page" | "embedded" | "tab";
  listTitle?: string;
  /** Header control for a saved conversation (specialist “Add to roster”). */
  renderThreadAction?: (conversationId: string) => ReactNode;
  /** Drawn inside the list scroller so an under-review veil can use native scroll. */
  bodyOverlay?: ReactNode;
}

export function InquiryInboxPanel({
  viewer,
  senderUserId,
  rows,
  loading = false,
  initialConversationId,
  emptyMessage,
  emptyActionHref,
  emptyActionLabel,
  demoLeads = [],
  previewLeads = demoLeads,
  onOpenConversation,
  onCloseThread,
  onHideConversation,
  onMarkConversationsRead,
  onMarkConversationsUnread,
  onExitPage,
  variant = "card",
  listTitle,
  renderThreadAction,
  bodyOverlay,
}: InquiryInboxPanelProps) {
  const titleId = useId();
  const isPage = variant === "page";
  const isTab = variant === "tab";
  const isEmbedded = variant === "embedded";
  const usesPageChrome = isPage || isEmbedded || isTab;
  const [mounted, setMounted] = useState(false);
  const [openId, setOpenId] = useState<string | null>(
    initialConversationId?.trim() || null
  );
  const [thread, setThread] = useState<InquiryThreadPayload | null>(null);
  const [loadingThread, setLoadingThread] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pendingDeleteIds, setPendingDeleteIds] = useState<string[]>([]);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [clientPreview, setClientPreview] = useState<InquiryClientPreview | null>(
    null
  );
  const pageRef = useRef<HTMLDivElement>(null);
  const [selecting, setSelecting] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const sendingRef = useRef(false);
  const previewRequestId = useRef(0);
  /** Conversation id last seen in the list. A deep link stays open until it was listed and then removed. */
  const listedOpenIdRef = useRef<string | null>(null);
  /** True once the address has shown this open thread. Until then a refresh must not close it. */
  const urlAdoptedOpenIdRef = useRef(false);
  const onCloseThreadRef = useRef(onCloseThread);
  onCloseThreadRef.current = onCloseThread;

  const swipeActions =
    viewer === "specialist" && Boolean(onHideConversation) && !selecting;
  const canSelect = Boolean(
    onHideConversation || onMarkConversationsRead || onMarkConversationsUnread
  );

  const leadFor = useCallback(
    (id: string) => previewLeads.find((lead) => lead.id === id),
    [previewLeads]
  );

  const openConversation = useCallback(
    async (id: string, options?: { notify?: boolean }) => {
      setOpenId(id);
      setError(null);
      if (options?.notify !== false) onOpenConversation?.(id);

      const demo = demoLeads.find((lead) => lead.id === id);
      if (demo || isDemoInquiryConversationId(id)) {
        setThread(
          threadFromDemoLead(
            demo ?? {
              id,
              name: "Client",
              intent: "",
              receivedAt: "",
              unread: false,
              clientEmail: "",
              actionLabel: "",
              topicLabels: [],
              replyTurn: "yours",
              messagePreview: "",
              messageBody: "",
              avatarUrl: "",
              clientUserId: "",
            }
          )
        );
        return;
      }

      setLoadingThread(true);
      const next = await loadInquiryThread(id);
      setThread(next);
      setLoadingThread(false);
      if (next) {
        await markInquiryThreadRead(id, viewer);
      }
    },
    [demoLeads, onOpenConversation, viewer]
  );

  const openConversationRef = useRef(openConversation);
  openConversationRef.current = openConversation;

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!isPage && !isTab) return;
    const unlock = lockOverlayDocumentScroll();
    if (isTab) {
      document.body.classList.add(TAB_LOCK_CLASS);
      document.documentElement.classList.add(TAB_LOCK_CLASS);
    }
    return () => {
      unlock();
      if (isTab) {
        document.body.classList.remove(TAB_LOCK_CLASS);
        document.documentElement.classList.remove(TAB_LOCK_CLASS);
      }
    };
  }, [isPage, isTab]);

  useEffect(() => {
    const lockPage = isPage || (isTab && Boolean(openId));
    if (!lockPage) return;
    document.body.classList.add(PAGE_LOCK_CLASS);
    document.documentElement.classList.add(PAGE_LOCK_CLASS);
    return () => {
      document.body.classList.remove(PAGE_LOCK_CLASS);
      document.documentElement.classList.remove(PAGE_LOCK_CLASS);
    };
  }, [isPage, isTab, openId]);

  const trackKeyboard = Boolean(openId) && (isPage || variant === "tab");

  useEffect(() => {
    if (!trackKeyboard) return;

    let resting = Math.max(window.innerHeight, window.visualViewport?.height ?? 0);

    function releasePage() {
      const page = pageRef.current;
      if (!page) return;
      page.style.top = "";
      page.style.height = "";
      page.style.bottom = "";
      page.style.transform = "";
      const composer = page.querySelector(".inquiry-thread-overlay .inquiry-thread__composer");
      if (composer instanceof HTMLElement) {
        composer.style.paddingBottom = "";
        composer.style.transform = "";
      }
    }

    function syncPageToKeyboard() {
      const page = pageRef.current;
      const viewport = window.visualViewport;
      const typing = isTypingField(document.activeElement);
      if (!page || !viewport || viewport.scale > 1.01 || !typing) {
        if (viewport && viewport.offsetTop < 40) {
          resting = Math.max(resting, viewport.height, window.innerHeight);
        }
        releasePage();
        return;
      }

      // A collapsed frame would squash the thread into a bar at the top.
      if (viewport.height < resting * 0.4) return;

      page.style.top = `${Math.round(viewport.offsetTop)}px`;
      page.style.height = `${Math.round(viewport.height)}px`;
      page.style.bottom = "auto";
      page.style.transform = "none";
      const composer = page.querySelector(".inquiry-thread-overlay .inquiry-thread__composer");
      if (composer instanceof HTMLElement) {
        composer.style.transform = "none";
        composer.style.paddingBottom = "0.4rem";
      }
    }

    syncPageToKeyboard();
    window.visualViewport?.addEventListener("resize", syncPageToKeyboard);
    window.visualViewport?.addEventListener("scroll", syncPageToKeyboard);
    window.addEventListener("resize", syncPageToKeyboard);
    document.addEventListener("focusin", syncPageToKeyboard);
    document.addEventListener("focusout", syncPageToKeyboard);
    return () => {
      window.visualViewport?.removeEventListener("resize", syncPageToKeyboard);
      window.visualViewport?.removeEventListener("scroll", syncPageToKeyboard);
      window.removeEventListener("resize", syncPageToKeyboard);
      document.removeEventListener("focusin", syncPageToKeyboard);
      document.removeEventListener("focusout", syncPageToKeyboard);
      releasePage();
    };
  }, [trackKeyboard]);

  useEffect(() => {
    const id = initialConversationId?.trim() || "";
    if (!id) return;
    // The address already has this thread. Opening it again would replace
    // the route and can lose to a navigation back to the live profile.
    void openConversationRef.current(id, { notify: false });
  }, [initialConversationId]);

  useEffect(() => {
    const id = openId?.trim() || "";
    if (!id || isDemoInquiryConversationId(id)) return;
    let cancelled = false;

    async function refreshOpenThread() {
      if (sendingRef.current || !id) return;
      const next = await loadInquiryThread(id);
      if (cancelled || !next) return;
      setThread(next);
      await markInquiryThreadRead(id, viewer);
    }

    function onUpdated() {
      void refreshOpenThread();
    }

    window.addEventListener("smoac:inquiry-updated", onUpdated);
    return () => {
      cancelled = true;
      window.removeEventListener("smoac:inquiry-updated", onUpdated);
    };
  }, [openId, viewer]);

  function handleBack() {
    setOpenId(null);
    setThread(null);
    setError(null);
    onCloseThread?.();
  }

  function exitSelectMode() {
    setSelecting(false);
    setSelectedIds([]);
  }

  function handleExitPage() {
    exitSelectMode();
    setOpenId(null);
    setThread(null);
    setError(null);
    onExitPage?.();
  }

  function toggleSelect(id: string) {
    setSelectedIds((current) =>
      current.includes(id)
        ? current.filter((item) => item !== id)
        : [...current, id]
    );
  }

  useEffect(() => {
    const id = openId?.trim() || "";
    if (!id) {
      listedOpenIdRef.current = null;
      urlAdoptedOpenIdRef.current = false;
      return;
    }
    if (initialConversationId?.trim() === id) {
      urlAdoptedOpenIdRef.current = true;
    }
    if (isDemoInquiryConversationId(id)) return;
    if (rows.some((row) => row.id === id)) {
      listedOpenIdRef.current = id;
      return;
    }
    // Deep link, or a tap whose address has not caught up. Closing here
    // replaces the route and can land on the live profile instead.
    if (initialConversationId?.trim() === id) return;
    if (!urlAdoptedOpenIdRef.current) return;
    if (listedOpenIdRef.current !== id) return;
    listedOpenIdRef.current = null;
    urlAdoptedOpenIdRef.current = false;
    setOpenId(null);
    setThread(null);
    setError(null);
    onCloseThreadRef.current?.();
  }, [initialConversationId, openId, rows]);

  useEffect(() => {
    const ids = new Set(rows.map((row) => row.id));
    setSelectedIds((current) => {
      const next = current.filter((id) => ids.has(id));
      return next.length === current.length ? current : next;
    });
  }, [rows]);

  useEffect(() => {
    if (!usesPageChrome) return;

    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      if (openId) {
        handleBack();
        return;
      }
      if (selecting) {
        exitSelectMode();
        return;
      }
      if (isPage) handleExitPage();
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [usesPageChrome, isPage, openId, selecting]);

  async function handleViewProfile(id: string) {
    const lead = leadFor(id);
    if (lead && isSmoacTeamInquiryLead(lead)) {
      previewRequestId.current += 1;
      setClientPreview(smoacTeamClientPreview(id));
      setPreviewLoading(false);
      setPreviewOpen(true);
      return;
    }
    const instant = lead ? previewFromLead(lead) : null;
    const requestId = ++previewRequestId.current;
    setPreviewOpen(true);
    setPreviewLoading(true);
    setClientPreview(instant);
    const fromApi = await fetchInquiryClientPreview(id);
    if (previewRequestId.current !== requestId) return;
    setClientPreview(fromApi ?? instant);
    setPreviewLoading(false);
  }

  async function handleConfirmDelete() {
    if (pendingDeleteIds.length === 0 || !onHideConversation) return;
    const ids = pendingDeleteIds;
    setDeleteBusy(true);
    for (const id of ids) {
      await onHideConversation(id);
      if (clientPreview?.conversationId === id) {
        setPreviewOpen(false);
        setClientPreview(null);
      }
    }
    setDeleteBusy(false);
    setPendingDeleteIds([]);
    exitSelectMode();
  }

  async function handleMarkSelected(kind: "read" | "unread") {
    if (selectedIds.length === 0) return;
    const ids = [...selectedIds];
    if (kind === "read") {
      await onMarkConversationsRead?.(ids);
    } else {
      await onMarkConversationsUnread?.(ids);
    }
    exitSelectMode();
  }

  async function handleSend(message: string) {
    if (!openId || !thread?.canReply) return;
    sendingRef.current = true;
    setSending(true);
    setError(null);
    const decision =
      viewer === "specialist" ? parseConsultationDecision(message) : null;
    const proposal =
      viewer === "specialist" ? parseConsultationProposal(message) : null;
    const proposalDecision =
      viewer === "client" ? parseConsultationProposalDecision(message) : null;
    const optimistic: InquiryThreadPayload = {
      ...thread,
      messages: [
        ...thread.messages.map((item): InquiryThreadMessage => {
          if (!item.consultation) return item;
          if (decision && item.id === decision.aboutMessageId) {
            return {
              ...item,
              consultation: {
                ...item.consultation,
                status: decision.status,
                proposal: item.consultation.proposal
                  ? { ...item.consultation.proposal, status: "declined" }
                  : undefined,
              },
            };
          }
          if (proposal && item.id === proposal.aboutMessageId) {
            return {
              ...item,
              consultation: {
                ...item.consultation,
                proposal: {
                  date: proposal.date,
                  time: proposal.time,
                  messageId: `local-proposal-${Date.now()}`,
                  status: "pending",
                },
              },
            };
          }
          if (
            proposalDecision &&
            item.id === proposalDecision.aboutMessageId &&
            item.consultation.proposal
          ) {
            const accepted = proposalDecision.status === "accepted";
            return {
              ...item,
              consultation: {
                ...item.consultation,
                date: accepted
                  ? item.consultation.proposal.date
                  : item.consultation.date,
                time: accepted
                  ? item.consultation.proposal.time
                  : item.consultation.time,
                status: accepted ? "accepted" : "declined",
                proposal: {
                  ...item.consultation.proposal,
                  status: proposalDecision.status,
                },
              },
            };
          }
          return item;
        }),
        {
          id: `local-${Date.now()}`,
          senderRole: viewer,
          body: displayInquiryMessageBody(message),
          createdAt: new Date().toISOString(),
        },
      ],
    };
    setThread(optimistic);

    try {
      const result = await submitInquiryReply({
        conversationId: openId,
        message,
        senderUserId,
        senderRole: viewer,
        specialistId: thread.specialistId,
        clientFirstName: thread.clientFirstName,
      });

      if (!result.ok) {
        setError(result.message);
        setThread(thread);
        return;
      }

      const refreshed = await loadInquiryThread(openId);
      if (refreshed) setThread(refreshed);
    } finally {
      sendingRef.current = false;
      setSending(false);
    }
  }

  const list = (
    <InquiryConversationList
      rows={rows}
      selecting={selecting}
      selectedIds={selectedIds}
      swipeActions={swipeActions}
      onSelect={(id) => {
        if (selecting) {
          toggleSelect(id);
          return;
        }
        void openConversation(id);
      }}
      onViewProfile={(id) => {
        void handleViewProfile(id);
      }}
      onDelete={(id) => setPendingDeleteIds([id])}
    />
  );

  const modals = (
    <>
      <InquiryDeleteConfirmModal
        open={pendingDeleteIds.length > 0}
        name={
          pendingDeleteIds.length === 1
            ? rows.find((row) => row.id === pendingDeleteIds[0])?.name ??
              leadFor(pendingDeleteIds[0])?.name ??
              (viewer === "client" ? "this specialist" : "this client")
            : ""
        }
        counterpart={viewer === "client" ? "specialist" : "client"}
        count={pendingDeleteIds.length}
        busy={deleteBusy}
        onCancel={() => {
          if (!deleteBusy) setPendingDeleteIds([]);
        }}
        onConfirm={() => {
          void handleConfirmDelete();
        }}
      />
      <InquiryClientPreviewModal
        open={previewOpen}
        preview={clientPreview}
        loading={previewLoading}
        onClose={() => {
          previewRequestId.current += 1;
          setPreviewOpen(false);
          setPreviewLoading(false);
          setClientPreview(null);
        }}
      />
    </>
  );

  const trustTarget =
    thread && openId && isPersistableInquiryId(openId)
      ? {
          specialistId: thread.specialistId,
          conversationId: openId,
          counterpartName:
            viewer === "client" ? thread.specialistName : thread.clientFirstName,
        }
      : null;
  const threadAction =
    trustTarget && renderThreadAction ? renderThreadAction(trustTarget.conversationId) : null;

  const threadLayer = openId ? (
    <div className="inquiry-thread-overlay" role="dialog" aria-modal="true">
      {loadingThread && !thread ? (
        <PageWaitState label="Opening conversation" compact />
      ) : thread ? (
        <InquiryThreadView
          viewer={viewer}
          thread={thread}
          sending={sending}
          error={error}
          layout="page"
          onBack={handleBack}
          onSend={(message) => {
            void handleSend(message);
          }}
          trust={trustTarget}
          headerAction={threadAction}
        />
      ) : (
        <div className="inquiry-inbox__missing">
          <p className="inquiry-inbox__status">Conversation not found.</p>
          <button
            type="button"
            className="smoac-control inquiry-thread__back-text"
            onClick={handleBack}
          >
            Back to {viewer === "client" ? "messages" : "inquiries"}
          </button>
        </div>
      )}
    </div>
  ) : null;

  if (usesPageChrome) {
    const page = (
      <div
        ref={pageRef}
        className={[
          "inquiry-inbox-page",
          isEmbedded ? "inquiry-inbox-page--embedded" : "",
          isTab ? "inquiry-inbox-page--tab" : "",
          isTab && openId ? "inquiry-inbox-page--thread" : "",
        ]
          .filter(Boolean)
          .join(" ")}
        role={isPage ? "dialog" : "region"}
        aria-modal={isPage ? true : undefined}
        aria-labelledby={titleId}
      >
        <header className="inquiry-inbox-page__chrome">
          {onExitPage ? (
            <FastActivateButton
              className="smoac-control inquiry-inbox-page__back"
              aria-label={
                viewer === "specialist" ? "Back to live profile" : "Back to profile"
              }
              onActivate={handleExitPage}
            >
              <ChevronLeftIcon className="inquiry-inbox-page__back-icon" />
            </FastActivateButton>
          ) : (
            <span className="inquiry-inbox-page__select-spacer" aria-hidden />
          )}
          <h1 id={titleId} className="inquiry-inbox-page__title">
            {listTitle || "Inquiries"}
          </h1>
          {canSelect ? (
            <FastActivateButton
              className="smoac-control inquiry-inbox-page__select"
              disabled={rows.length === 0 && !selecting}
              aria-pressed={selecting}
              onActivate={() => {
                if (selecting) {
                  exitSelectMode();
                  return;
                }
                setSelecting(true);
              }}
            >
              {selecting ? "Cancel" : "Select"}
            </FastActivateButton>
          ) : (
            <span className="inquiry-inbox-page__select-spacer" aria-hidden />
          )}
        </header>

        <div className="inquiry-inbox-page__body">
          {bodyOverlay}
          {loading && rows.length === 0 ? (
            <InquiryInboxLoading />
          ) : rows.length === 0 ? (
            <DashboardEmptyState
              message={emptyMessage}
              actionHref={emptyActionHref}
              actionLabel={emptyActionLabel}
            />
          ) : (
            list
          )}
        </div>

        {selecting ? (
          <div className="inquiry-inbox-page__footer">
            <div className="inquiry-inbox-page__footer-read">
              {onMarkConversationsRead ? (
                <FastActivateButton
                  className="smoac-control inquiry-inbox-page__mark"
                  disabled={
                    selectedIds.length === 0 ||
                    !rows.some(
                      (row) => selectedIds.includes(row.id) && row.unread
                    )
                  }
                  aria-label="Mark as read"
                  onActivate={() => {
                    void handleMarkSelected("read");
                  }}
                >
                  Mark read
                </FastActivateButton>
              ) : null}
              {onMarkConversationsUnread ? (
                <FastActivateButton
                  className="smoac-control inquiry-inbox-page__mark"
                  disabled={
                    selectedIds.length === 0 ||
                    !rows.some(
                      (row) => selectedIds.includes(row.id) && !row.unread
                    )
                  }
                  aria-label="Mark as unread"
                  onActivate={() => {
                    void handleMarkSelected("unread");
                  }}
                >
                  Mark unread
                </FastActivateButton>
              ) : null}
            </div>
            {onHideConversation ? (
              <FastActivateButton
                className="smoac-control inquiry-inbox-page__delete"
                disabled={selectedIds.length === 0}
                onActivate={() => setPendingDeleteIds([...selectedIds])}
              >
                {selectedIds.length > 1
                  ? `Delete (${selectedIds.length})`
                  : "Delete"}
              </FastActivateButton>
            ) : null}
          </div>
        ) : null}

        {threadLayer}
        {modals}
      </div>
    );

    if (isEmbedded) return page;
    if (!mounted || typeof document === "undefined") return null;
    return createPortal(page, document.body);
  }

  if (openId) {
    if (loadingThread && !thread) {
      return (
        <PageWaitState label="Opening conversation" compact />
      );
    }
    if (!thread) {
      return (
        <div className="inquiry-inbox__missing">
          <p className="inquiry-inbox__status">Conversation not found.</p>
          <button
            type="button"
            className="smoac-control inquiry-thread__back-text"
            onClick={handleBack}
          >
            Back to {viewer === "client" ? "messages" : "inquiries"}
          </button>
        </div>
      );
    }
    return (
      <InquiryThreadView
        viewer={viewer}
        thread={thread}
        sending={sending}
        error={error}
        layout={variant}
        onBack={handleBack}
        onSend={(message) => {
          void handleSend(message);
        }}
        trust={trustTarget}
        headerAction={threadAction}
      />
    );
  }

  if (loading && rows.length === 0) {
    return <InquiryInboxLoading />;
  }

  if (rows.length === 0) {
    return (
      <DashboardEmptyState
        message={emptyMessage}
        actionHref={emptyActionHref}
        actionLabel={emptyActionLabel}
      />
    );
  }

  return (
    <div className="inquiry-inbox">
      {listTitle ? <h2 className="inquiry-inbox__title">{listTitle}</h2> : null}
      {list}
      {modals}
    </div>
  );
}
