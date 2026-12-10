import type { InquiryThreadMessage } from "@/types/inquiry";

export const CONSULTATION_TYPES = [
  { id: "in_person", label: "In-person" },
  { id: "phone", label: "Phone call" },
  { id: "zoom_facetime", label: "Zoom / FaceTime" },
] as const;

export type ConsultationTypeId = (typeof CONSULTATION_TYPES)[number]["id"];
export type ConsultationStatus = "pending" | "accepted" | "declined";

export interface ConsultationRequestDetails {
  type: ConsultationTypeId;
  /** Local calendar day, YYYY-MM-DD. */
  date: string;
  /** 24-hour HH:mm. */
  time: string;
  status: ConsultationStatus;
}

const REQUEST_MARKER =
  /^\[\[consultation-request\|(in_person|phone|zoom_facetime)\|(\d{4}-\d{2}-\d{2})\|(\d{2}:\d{2})\]\]\s*/;

/** A saved booking should not reopen inside a normal inquiry. */
export function isConsultationRequestMessage(message: string): boolean {
  return message.includes("[[consultation-request|");
}

const DECISION_MARKER =
  /^\[\[consultation-decision\|(accepted|declined)\|([^\s\]]+)\]\]\s*/;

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

export function stripConsultationMarker(body: string): string {
  return body.replace(REQUEST_MARKER, "").replace(DECISION_MARKER, "").trim();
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

export function isConsultationDecisionBody(body: string): boolean {
  return DECISION_MARKER.test(body.trim());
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

/** Attach accept/decline state and hide the machine marker from the bubble. */
export function annotateConsultationMessages(
  messages: AnnotateInput[]
): InquiryThreadMessage[] {
  const details = new Map<string, ConsultationRequestDetails>();

  for (const message of messages) {
    if (message.senderRole !== "client") continue;
    const request = parseConsultationRequest(message.body);
    if (!request) continue;
    details.set(message.id, { ...request, status: "pending" });
  }

  for (const message of messages) {
    if (message.senderRole !== "specialist") continue;
    const decision = parseConsultationDecision(message.body);
    if (!decision) continue;
    const current = details.get(decision.aboutMessageId);
    if (!current) continue;
    details.set(decision.aboutMessageId, {
      ...current,
      status: decision.status,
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
