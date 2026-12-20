import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  annotateConsultationMessages,
  composeConsultationDecisionBody,
  composeConsultationRequestBody,
  formatConsultationRequestSentence,
  isConsultationDecisionBody,
  isConsultationRequestMessage,
  parseConsultationRequest,
  stripConsultationMarker,
} from "@/lib/consultation-request";
import { displayInquiryMessageBody } from "@/lib/inquiry/inquiry-message-body";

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
});
