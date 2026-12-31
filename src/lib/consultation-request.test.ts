import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  annotateConsultationMessages,
  composeConsultationDecisionBody,
  composeConsultationProposalBody,
  composeConsultationProposalDecisionBody,
  composeConsultationRequestBody,
  CONSULTATION_LEAD_TIME_MESSAGE,
  consultationTimesForDay,
  earliestBookableConsultationMonth,
  formatConsultationRequestSentence,
  isConsultationDayBookable,
  isConsultationDecisionBody,
  isConsultationRequestMessage,
  isConsultationSlotBookable,
  parseConsultationRequest,
  stripConsultationMarker,
  validateConsultationRequestTiming,
} from "@/lib/consultation-request";
import { displayInquiryMessageBody } from "@/lib/inquiry/inquiry-message-body";
import { validateInquiryDraft } from "@/lib/pending-inquiry-storage";

const REQUEST = {
  type: "phone" as const,
  date: "2026-11-24",
  time: "10:00",
  specialistName: "Jordan Lee",
};

describe("consultation requests", () => {
  it("writes the confirm sentence with the specialist, day, and time", () => {
    assert.equal(
      formatConsultationRequestSentence(REQUEST),
      "Request a Phone call consultation with specialist Jordan Lee on Tuesday, November 24 at 10:00 AM."
    );
    assert.match(
      formatConsultationRequestSentence({
        ...REQUEST,
        type: "in_person",
      }),
      /^Request an In-person consultation /
    );
  });

  it("recognizes a saved consultation so a normal inquiry can ignore it", () => {
    const body = composeConsultationRequestBody(REQUEST);
    assert.equal(isConsultationRequestMessage(body), true);
    assert.equal(isConsultationRequestMessage("Can we train mornings?"), false);
  });

  it("keeps a machine marker the inbox can strip", () => {
    const body = composeConsultationRequestBody(REQUEST);
    assert.equal(parseConsultationRequest(body)?.type, "phone");
    assert.equal(parseConsultationRequest(body)?.date, "2026-11-24");
    assert.equal(
      displayInquiryMessageBody(body),
      "Request a Phone call consultation with specialist Jordan Lee on Tuesday, November 24 at 10:00 AM."
    );
    assert.equal(stripConsultationMarker(body), displayInquiryMessageBody(body));
  });

  it("lets a specialist accept or decline without closing the thread", () => {
    const request = composeConsultationRequestBody({
      ...REQUEST,
      type: "zoom_facetime",
    });
    const decision = composeConsultationDecisionBody({
      status: "accepted",
      aboutMessageId: "msg-1",
      type: "zoom_facetime",
      date: REQUEST.date,
      time: REQUEST.time,
    });
    assert.equal(isConsultationDecisionBody(decision), true);
    const thread = annotateConsultationMessages([
      {
        id: "msg-1",
        senderRole: "client",
        body: request,
        createdAt: "2026-11-22T00:00:00.000Z",
      },
      {
        id: "msg-2",
        senderRole: "specialist",
        body: decision,
        createdAt: "2026-11-22T01:00:00.000Z",
      },
      {
        id: "msg-3",
        senderRole: "specialist",
        body: "Call me at 555-0100.",
        createdAt: "2026-11-22T01:05:00.000Z",
        readByClient: true,
        readAt: "2026-11-22T01:06:00.000Z",
      },
    ]);
    assert.equal(thread[0]?.consultation?.status, "accepted");
    assert.equal(thread[1]?.consultation, undefined);
    assert.match(thread[1]?.body ?? "", /^Accepted the Zoom \/ FaceTime/);
    assert.equal(thread[2]?.body, "Call me at 555-0100.");
    assert.equal(thread[2]?.readByClient, true);
    assert.equal(thread[2]?.readAt, "2026-11-22T01:06:00.000Z");
    assert.equal(thread[1]?.readByClient, undefined);
  });

  it("ignores a decision that did not come from the specialist", () => {
    const request = composeConsultationRequestBody(REQUEST);
    const thread = annotateConsultationMessages([
      {
        id: "msg-1",
        senderRole: "client",
        body: request,
        createdAt: "2026-11-22T00:00:00.000Z",
      },
      {
        id: "msg-2",
        senderRole: "client",
        body: composeConsultationDecisionBody({
          status: "accepted",
          aboutMessageId: "msg-1",
          type: "phone",
          date: REQUEST.date,
          time: REQUEST.time,
        }),
        createdAt: "2026-11-22T01:00:00.000Z",
      },
    ]);
    assert.equal(thread[0]?.consultation?.status, "pending");
  });

  it("lets a specialist propose another time and the client accept it", () => {
    const request = composeConsultationRequestBody(REQUEST);
    const proposal = composeConsultationProposalBody({
      aboutMessageId: "msg-1",
      type: "phone",
      date: "2026-11-25",
      time: "14:00",
    });
    const pending = annotateConsultationMessages([
      {
        id: "msg-1",
        senderRole: "client",
        body: request,
        createdAt: "2026-11-22T00:00:00.000Z",
      },
      {
        id: "msg-2",
        senderRole: "specialist",
        body: proposal,
        createdAt: "2026-11-22T01:00:00.000Z",
      },
    ]);
    assert.equal(pending[0]?.consultation?.status, "pending");
    assert.equal(pending[0]?.consultation?.proposal?.status, "pending");
    assert.equal(pending[0]?.consultation?.proposal?.date, "2026-11-25");
    assert.equal(pending[0]?.consultation?.proposal?.time, "14:00");
    assert.match(pending[1]?.body ?? "", /^Proposed a different time/);

    const accepted = annotateConsultationMessages([
      {
        id: "msg-1",
        senderRole: "client",
        body: request,
        createdAt: "2026-11-22T00:00:00.000Z",
      },
      {
        id: "msg-2",
        senderRole: "specialist",
        body: proposal,
        createdAt: "2026-11-22T01:00:00.000Z",
      },
      {
        id: "msg-3",
        senderRole: "client",
        body: composeConsultationProposalDecisionBody({
          status: "accepted",
          aboutMessageId: "msg-1",
          type: "phone",
          date: "2026-11-25",
          time: "14:00",
        }),
        createdAt: "2026-11-22T02:00:00.000Z",
      },
    ]);
    assert.equal(accepted[0]?.consultation?.status, "accepted");
    assert.equal(accepted[0]?.consultation?.date, "2026-11-25");
    assert.equal(accepted[0]?.consultation?.time, "14:00");
    assert.equal(accepted[0]?.consultation?.proposal?.status, "accepted");
  });

  it("closes the request when the client declines a proposed time", () => {
    const thread = annotateConsultationMessages([
      {
        id: "msg-1",
        senderRole: "client",
        body: composeConsultationRequestBody(REQUEST),
        createdAt: "2026-11-22T00:00:00.000Z",
      },
      {
        id: "msg-2",
        senderRole: "specialist",
        body: composeConsultationProposalBody({
          aboutMessageId: "msg-1",
          type: "phone",
          date: "2026-11-25",
          time: "14:00",
        }),
        createdAt: "2026-11-22T01:00:00.000Z",
      },
      {
        id: "msg-3",
        senderRole: "client",
        body: composeConsultationProposalDecisionBody({
          status: "declined",
          aboutMessageId: "msg-1",
          type: "phone",
          date: "2026-11-25",
          time: "14:00",
        }),
        createdAt: "2026-11-22T02:00:00.000Z",
      },
    ]);
    assert.equal(thread[0]?.consultation?.status, "declined");
    assert.equal(thread[0]?.consultation?.proposal?.status, "declined");
  });

  it("blocks times that already passed and slots sooner than 24 hours", () => {
    const now = new Date(2026, 11, 31, 15, 0, 0);
    assert.equal(isConsultationSlotBookable("2026-12-31", "10:00", now), false);
    assert.equal(isConsultationSlotBookable("2026-12-31", "18:00", now), false);
    assert.equal(isConsultationDayBookable("2026-12-31", now), false);
    assert.equal(isConsultationSlotBookable("2027-01-01", "14:30", now), false);
    assert.equal(isConsultationSlotBookable("2027-01-01", "15:00", now), true);
    assert.equal(isConsultationSlotBookable("2027-01-01", "15:30", now), true);
    assert.deepEqual(
      consultationTimesForDay("2027-01-01", now).map((option) => option.value)[0],
      "15:00"
    );
    assert.equal(isConsultationDayBookable("2027-01-02", now), true);
  });

  it("opens the calendar on the first month that still has a bookable day", () => {
    const lateDecember = new Date(2026, 11, 31, 21, 30, 0);
    const month = earliestBookableConsultationMonth(lateDecember);
    assert.equal(month.getFullYear(), 2027);
    assert.equal(month.getMonth(), 0);
    assert.equal(isConsultationDayBookable("2027-01-01", lateDecember), false);
    assert.equal(isConsultationSlotBookable("2027-01-02", "06:00", lateDecember), true);
  });

  it("rejects a consultation request that is inside the 24-hour window", () => {
    const now = new Date(2026, 11, 31, 15, 0, 0);
    const past = composeConsultationRequestBody({
      ...REQUEST,
      date: "2026-12-31",
      time: "10:00",
    });
    const soon = composeConsultationRequestBody({
      ...REQUEST,
      date: "2027-01-01",
      time: "10:00",
    });
    const later = composeConsultationRequestBody({
      ...REQUEST,
      date: "2027-01-02",
      time: "10:00",
    });
    assert.deepEqual(validateConsultationRequestTiming(past, now), {
      ok: false,
      message: CONSULTATION_LEAD_TIME_MESSAGE,
    });
    assert.deepEqual(validateConsultationRequestTiming(soon, now), {
      ok: false,
      message: CONSULTATION_LEAD_TIME_MESSAGE,
    });
    assert.deepEqual(validateConsultationRequestTiming(later, now), { ok: true });
    assert.deepEqual(
      validateInquiryDraft(
        {
          specialistId: "jordan-lee",
          inquiryAction: "book_consultation",
          inquiryTopics: [],
          message: past,
        },
        { now }
      ),
      { ok: false, message: CONSULTATION_LEAD_TIME_MESSAGE }
    );
    assert.deepEqual(
      validateInquiryDraft(
        {
          specialistId: "jordan-lee",
          inquiryAction: "book_consultation",
          inquiryTopics: [],
          message: later,
        },
        { now }
      ),
      { ok: true }
    );
  });

  it("reads a consultation wall-clock time in the client's time zone", () => {
    const now = new Date("2026-12-31T23:00:00.000Z");
    assert.equal(
      isConsultationSlotBookable(
        "2027-01-01",
        "10:00",
        now,
        "America/Los_Angeles"
      ),
      false
    );
    assert.equal(
      isConsultationSlotBookable(
        "2027-01-01",
        "16:00",
        now,
        "America/Los_Angeles"
      ),
      true
    );
  });
});
