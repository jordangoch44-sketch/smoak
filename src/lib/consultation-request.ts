import type { InquiryThreadMessage } from "@/types/inquiry";

export const CONSULTATION_TYPES = [
  { id: "in_person", label: "In-person" },
  { id: "phone", label: "Phone call" },
  { id: "zoom_facetime", label: "Zoom / FaceTime" },
] as const;

export type ConsultationTypeId = (typeof CONSULTATION_TYPES)[number]["id"];
export type ConsultationStatus = "pending" | "accepted" | "declined";

export interface ConsultationProposalDetails {
  /** Local calendar day, YYYY-MM-DD. */
  date: string;
  /** 24-hour HH:mm. */
  time: string;
  messageId: string;
  status: ConsultationStatus;
}

export interface ConsultationRequestDetails {
  type: ConsultationTypeId;
  /** Local calendar day, YYYY-MM-DD. */
  date: string;
  /** 24-hour HH:mm. */
  time: string;
  status: ConsultationStatus;
  proposal?: ConsultationProposalDetails;
}

const REQUEST_MARKER =
  /^\[\[consultation-request\|(in_person|phone|zoom_facetime)\|(\d{4}-\d{2}-\d{2})\|(\d{2}:\d{2})\]\]\s*/;

/** A saved booking should not reopen inside a normal inquiry. */
export function isConsultationRequestMessage(message: string): boolean {
  return message.includes("[[consultation-request|");
}

const DECISION_MARKER =
  /^\[\[consultation-decision\|(accepted|declined)\|([^\s\]]+)\]\]\s*/;

const PROPOSAL_MARKER =
  /^\[\[consultation-proposal\|([^\s\]]+)\|(\d{4}-\d{2}-\d{2})\|(\d{2}:\d{2})\]\]\s*/;

const PROPOSAL_DECISION_MARKER =
  /^\[\[consultation-proposal-decision\|(accepted|declined)\|([^\s\]]+)\]\]\s*/;

function isConsultationType(value: string): value is ConsultationTypeId {
  return CONSULTATION_TYPES.some((type) => type.id === value);
}

export function consultationTypeLabel(type: ConsultationTypeId): string {
  return CONSULTATION_TYPES.find((item) => item.id === type)?.label ?? type;
}

export function consultationArticle(label: string): "a" | "an" {
  return /^[aeiou]/i.test(label.trim()) ? "an" : "a";
}

export function isoDate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function parseIsoDate(iso: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(year, month - 1, day);
  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day
  ) {
    return null;
  }
  return date;
}

export function formatConsultationDay(iso: string): string {
  const date = parseIsoDate(iso);
  if (!date) return "";
  return date.toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
  });
}

export function formatConsultationTime(hhmm: string): string {
  const match = /^(\d{2}):(\d{2})$/.exec(hhmm);
  if (!match) return "";
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours > 23 || minutes > 59) return "";
  const suffix = hours >= 12 ? "PM" : "AM";
  const hour12 = hours % 12 || 12;
  return `${hour12}:${String(minutes).padStart(2, "0")} ${suffix}`;
}

/** 6:00 AM through 9:00 PM, every 30 minutes. */
export const CONSULTATION_TIME_OPTIONS: readonly { value: string; label: string }[] =
  Array.from({ length: ((21 - 6) * 60) / 30 + 1 }, (_, index) => {
    const minutes = 6 * 60 + index * 30;
    const value = `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
    return { value, label: formatConsultationTime(value) };
  });

/** Clients must book a consultation at least this far ahead. */
export const CONSULTATION_MIN_LEAD_MS = 24 * 60 * 60 * 1000;

export const CONSULTATION_LEAD_TIME_MESSAGE =
  "Book a consultation at least 24 hours in advance.";

export const CONSULTATION_REQUEST_INCOMPLETE_MESSAGE =
  "Choose a consultation type, day, and time.";

function parseHhMm(hhmm: string): { hours: number; minutes: number } | null {
  const match = /^(\d{2}):(\d{2})$/.exec(hhmm);
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours > 23 || minutes > 59) return null;
  return { hours, minutes };
}

export function isConsultationTimeOption(time: string): boolean {
  return CONSULTATION_TIME_OPTIONS.some((option) => option.value === time);
}

/** A time zone the runtime can format with, or undefined. */
export function sanitizeConsultationTimeZone(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const timeZone = value.trim();
  if (!timeZone || timeZone.length > 64) return undefined;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone });
    return timeZone;
  } catch {
    return undefined;
  }
}

export function deviceConsultationTimeZone(): string {
  try {
    return (
      sanitizeConsultationTimeZone(
        Intl.DateTimeFormat().resolvedOptions().timeZone
      ) ?? "UTC"
    );
  } catch {
    return "UTC";
  }
}

function timeZoneOffsetMs(instant: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(instant);
  const map = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  const asUtc = Date.UTC(
    Number(map.year),
    Number(map.month) - 1,
    Number(map.day),
    Number(map.hour),
    Number(map.minute),
    Number(map.second)
  );
  return asUtc - instant.getTime();
}

/** Local wall-clock instant for a consultation day and time. */
export function consultationSlotLocalDate(
  dateIso: string,
  time: string
): Date | null {
  const day = parseIsoDate(dateIso);
  const parsed = parseHhMm(time);
  if (!day || !parsed) return null;
  return new Date(
    day.getFullYear(),
    day.getMonth(),
    day.getDate(),
    parsed.hours,
    parsed.minutes,
    0,
    0
  );
}

/** Absolute instant for a consultation wall-clock time in `timeZone`. */
export function consultationSlotInstantInZone(
  dateIso: string,
  time: string,
  timeZone: string
): Date | null {
  const day = parseIsoDate(dateIso);
  const parsed = parseHhMm(time);
  const zone = sanitizeConsultationTimeZone(timeZone);
  if (!day || !parsed || !zone) return null;
  const utcGuess = Date.UTC(
    day.getFullYear(),
    day.getMonth(),
    day.getDate(),
    parsed.hours,
    parsed.minutes,
    0
  );
  const offset = timeZoneOffsetMs(new Date(utcGuess), zone);
  let instant = new Date(utcGuess - offset);
  const adjusted = timeZoneOffsetMs(instant, zone);
  if (adjusted !== offset) {
    instant = new Date(utcGuess - adjusted);
  }
  return instant;
}

export function consultationSlotInstant(
  dateIso: string,
  time: string,
  timeZone?: string
): Date | null {
  if (timeZone) return consultationSlotInstantInZone(dateIso, time, timeZone);
  return consultationSlotLocalDate(dateIso, time);
}

export function isConsultationSlotBookable(
  dateIso: string,
  time: string,
  now: Date = new Date(),
  timeZone?: string
): boolean {
  if (!isConsultationTimeOption(time)) return false;
  const slot = consultationSlotInstant(dateIso, time, timeZone);
  if (!slot) return false;
  return slot.getTime() >= now.getTime() + CONSULTATION_MIN_LEAD_MS;
}

export function consultationTimesForDay(
  dateIso: string,
  now: Date = new Date(),
  timeZone?: string
): readonly { value: string; label: string }[] {
  return CONSULTATION_TIME_OPTIONS.filter((option) =>
    isConsultationSlotBookable(dateIso, option.value, now, timeZone)
  );
}

export function isConsultationDayBookable(
  dateIso: string,
  now: Date = new Date(),
  timeZone?: string
): boolean {
  return consultationTimesForDay(dateIso, now, timeZone).length > 0;
}

/** First month that still has a bookable consultation day. */
export function earliestBookableConsultationMonth(
  now: Date = new Date()
): Date {
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  for (let offset = 0; offset < 4; offset += 1) {
    const day = new Date(start);
    day.setDate(start.getDate() + offset);
    if (isConsultationDayBookable(isoDate(day), now)) {
      return new Date(day.getFullYear(), day.getMonth(), 1);
    }
  }
  return new Date(now.getFullYear(), now.getMonth() + 1, 1);
}

export function validateConsultationRequestTiming(
  message: string,
  now: Date = new Date(),
  timeZone?: string
): { ok: true } | { ok: false; message: string } {
  const request = parseConsultationRequest(message);
  if (!request) {
    return { ok: false, message: CONSULTATION_REQUEST_INCOMPLETE_MESSAGE };
  }
  if (!isConsultationSlotBookable(request.date, request.time, now, timeZone)) {
    return { ok: false, message: CONSULTATION_LEAD_TIME_MESSAGE };
  }
  return { ok: true };
}

export function formatConsultationRequestSentence(input: {
  type: ConsultationTypeId;
  date: string;
  time: string;
  specialistName: string;
}): string {
  const label = consultationTypeLabel(input.type);
  const day = formatConsultationDay(input.date);
  const time = formatConsultationTime(input.time);
  const name = input.specialistName.trim() || "this specialist";
  if (!day || !time) return "";
  return `Request ${consultationArticle(label)} ${label} consultation with specialist ${name} on ${day} at ${time}.`;
}

export function formatConsultationDecisionSentence(input: {
  status: "accepted" | "declined";
  type: ConsultationTypeId;
  date: string;
  time: string;
}): string {
  const label = consultationTypeLabel(input.type);
  const day = formatConsultationDay(input.date);
  const time = formatConsultationTime(input.time);
  if (!day || !time) return "";
  const verb = input.status === "accepted" ? "Accepted" : "Declined";
  return `${verb} the ${label} consultation on ${day} at ${time}.`;
}

export function formatConsultationProposalSentence(input: {
  type: ConsultationTypeId;
  date: string;
  time: string;
}): string {
  const label = consultationTypeLabel(input.type);
  const day = formatConsultationDay(input.date);
  const time = formatConsultationTime(input.time);
  if (!day || !time) return "";
  return `Proposed a different time for the ${label} consultation: ${day} at ${time}.`;
}

export function formatConsultationProposalDecisionSentence(input: {
  status: "accepted" | "declined";
  type: ConsultationTypeId;
  date: string;
  time: string;
}): string {
  const label = consultationTypeLabel(input.type);
  const day = formatConsultationDay(input.date);
  const time = formatConsultationTime(input.time);
  if (!day || !time) return "";
  if (input.status === "accepted") {
    return `Accepted the proposed ${label} consultation on ${day} at ${time}.`;
  }
  return `Declined the proposed ${label} consultation on ${day} at ${time}.`;
}

export function composeConsultationRequestBody(input: {
  type: ConsultationTypeId;
  date: string;
  time: string;
  specialistName: string;
  comment?: string;
}): string {
  const sentence = formatConsultationRequestSentence(input);
  if (!sentence) return "";
  const comment = input.comment?.replace(/\s+/g, " ").trim() ?? "";
  const visible = comment ? `${sentence} ${comment}` : sentence;
  return `[[consultation-request|${input.type}|${input.date}|${input.time}]] ${visible}`;
}

export function composeConsultationDecisionBody(input: {
  status: "accepted" | "declined";
  aboutMessageId: string;
  type: ConsultationTypeId;
  date: string;
  time: string;
}): string {
  const sentence = formatConsultationDecisionSentence(input);
  const about = input.aboutMessageId.trim();
  if (!sentence || !about) return "";
  return `[[consultation-decision|${input.status}|${about}]] ${sentence}`;
}

export function composeConsultationProposalBody(input: {
  aboutMessageId: string;
  type: ConsultationTypeId;
  date: string;
  time: string;
}): string {
  const sentence = formatConsultationProposalSentence(input);
  const about = input.aboutMessageId.trim();
  if (!sentence || !about) return "";
  return `[[consultation-proposal|${about}|${input.date}|${input.time}]] ${sentence}`;
}

export function composeConsultationProposalDecisionBody(input: {
  status: "accepted" | "declined";
  aboutMessageId: string;
  type: ConsultationTypeId;
  date: string;
  time: string;
}): string {
  const sentence = formatConsultationProposalDecisionSentence(input);
  const about = input.aboutMessageId.trim();
  if (!sentence || !about) return "";
  return `[[consultation-proposal-decision|${input.status}|${about}]] ${sentence}`;
}

export function stripConsultationMarker(body: string): string {
  return body
    .replace(REQUEST_MARKER, "")
    .replace(DECISION_MARKER, "")
    .replace(PROPOSAL_DECISION_MARKER, "")
    .replace(PROPOSAL_MARKER, "")
    .trim();
}

export function parseConsultationRequest(
  body: string
): Omit<ConsultationRequestDetails, "status"> | null {
  const match = REQUEST_MARKER.exec(body.trim());
  if (!match) return null;
  const type = match[1] ?? "";
  const date = match[2] ?? "";
  const time = match[3] ?? "";
  if (!isConsultationType(type) || !parseIsoDate(date) || !formatConsultationTime(time)) {
    return null;
  }
  return { type, date, time };
}

export function parseConsultationDecision(body: string): {
  status: "accepted" | "declined";
  aboutMessageId: string;
} | null {
  const match = DECISION_MARKER.exec(body.trim());
  if (!match) return null;
  const status = match[1];
  const aboutMessageId = match[2]?.trim() ?? "";
  if ((status !== "accepted" && status !== "declined") || !aboutMessageId) {
    return null;
  }
  return { status, aboutMessageId };
}

export function parseConsultationProposal(body: string): {
  aboutMessageId: string;
  date: string;
  time: string;
} | null {
  const match = PROPOSAL_MARKER.exec(body.trim());
  if (!match) return null;
  const aboutMessageId = match[1]?.trim() ?? "";
  const date = match[2] ?? "";
  const time = match[3] ?? "";
  if (
    !aboutMessageId ||
    !parseIsoDate(date) ||
    !formatConsultationTime(time) ||
    !isConsultationTimeOption(time)
  ) {
    return null;
  }
  return { aboutMessageId, date, time };
}

export function parseConsultationProposalDecision(body: string): {
  status: "accepted" | "declined";
  aboutMessageId: string;
} | null {
  const match = PROPOSAL_DECISION_MARKER.exec(body.trim());
  if (!match) return null;
  const status = match[1];
  const aboutMessageId = match[2]?.trim() ?? "";
  if ((status !== "accepted" && status !== "declined") || !aboutMessageId) {
    return null;
  }
  return { status, aboutMessageId };
}

export function isConsultationDecisionBody(body: string): boolean {
  return DECISION_MARKER.test(body.trim());
}

export function isConsultationProposalBody(body: string): boolean {
  return PROPOSAL_MARKER.test(body.trim());
}

export function isConsultationProposalDecisionBody(body: string): boolean {
  return PROPOSAL_DECISION_MARKER.test(body.trim());
}

export function isSpecialistConsultationActionBody(body: string): boolean {
  return isConsultationDecisionBody(body) || isConsultationProposalBody(body);
}

export function buildConsultationCalendar(month: Date): {
  label: string;
  cells: Array<{ iso: string; day: number } | null>;
} {
  const start = new Date(month.getFullYear(), month.getMonth(), 1);
  const label = start.toLocaleDateString("en-US", {
    month: "long",
    year: "numeric",
  });
  const lead = start.getDay();
  const daysInMonth = new Date(
    start.getFullYear(),
    start.getMonth() + 1,
    0
  ).getDate();
  const cells: Array<{ iso: string; day: number } | null> = Array.from(
    { length: lead },
    () => null
  );
  for (let day = 1; day <= daysInMonth; day += 1) {
    const date = new Date(start.getFullYear(), start.getMonth(), day);
    cells.push({ iso: isoDate(date), day });
  }
  while (cells.length % 7 !== 0) cells.push(null);
  return { label, cells };
}

export function shiftConsultationMonth(month: Date, delta: number): Date {
  return new Date(month.getFullYear(), month.getMonth() + delta, 1);
}

interface AnnotateInput {
  id: string;
  senderRole: "client" | "specialist";
  body: string;
  createdAt: string;
  readByClient?: boolean;
  readAt?: string;
}

function closePendingProposal(
  current: ConsultationRequestDetails,
  status: ConsultationStatus
): ConsultationRequestDetails {
  if (!current.proposal || current.proposal.status !== "pending") return current;
  return {
    ...current,
    proposal: { ...current.proposal, status },
  };
}

/** Attach accept/decline/proposal state and hide the machine marker from the bubble. */
export function annotateConsultationMessages(
  messages: AnnotateInput[]
): InquiryThreadMessage[] {
  const details = new Map<string, ConsultationRequestDetails>();

  for (const message of messages) {
    if (message.senderRole === "client") {
      const request = parseConsultationRequest(message.body);
      if (request) {
        details.set(message.id, { ...request, status: "pending" });
        continue;
      }
      const proposalDecision = parseConsultationProposalDecision(message.body);
      if (!proposalDecision) continue;
      const current = details.get(proposalDecision.aboutMessageId);
      if (
        !current ||
        current.status !== "pending" ||
        current.proposal?.status !== "pending"
      ) {
        continue;
      }
      if (proposalDecision.status === "accepted") {
        details.set(proposalDecision.aboutMessageId, {
          ...current,
          date: current.proposal.date,
          time: current.proposal.time,
          status: "accepted",
          proposal: { ...current.proposal, status: "accepted" },
        });
      } else {
        details.set(proposalDecision.aboutMessageId, {
          ...current,
          status: "declined",
          proposal: { ...current.proposal, status: "declined" },
        });
      }
      continue;
    }

    const decision = parseConsultationDecision(message.body);
    if (decision) {
      const current = details.get(decision.aboutMessageId);
      if (!current) continue;
      details.set(
        decision.aboutMessageId,
        closePendingProposal({ ...current, status: decision.status }, "declined")
      );
      continue;
    }

    const proposal = parseConsultationProposal(message.body);
    if (!proposal) continue;
    const current = details.get(proposal.aboutMessageId);
    if (!current || current.status !== "pending") continue;
    details.set(proposal.aboutMessageId, {
      ...current,
      proposal: {
        date: proposal.date,
        time: proposal.time,
        messageId: message.id,
        status: "pending",
      },
    });
  }

  return messages.map((message) => {
    const consultation = details.get(message.id);
    return {
      id: message.id,
      senderRole: message.senderRole,
      body: stripConsultationMarker(message.body),
      createdAt: message.createdAt,
      ...(message.readByClient ? { readByClient: true } : {}),
      ...(message.readAt ? { readAt: message.readAt } : {}),
      ...(consultation ? { consultation } : {}),
    };
  });
}
