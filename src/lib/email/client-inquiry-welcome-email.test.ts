import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildClientInquiryWelcomeEmail } from "@/lib/email/client-inquiry-welcome-email";

describe("inquiry signup welcome", () => {
  it("welcomes the client and shows the request they sent", () => {
    const mail = buildClientInquiryWelcomeEmail({
      to: "frida@example.com",
      firstName: "Frida",
      specialistName: "Lili",
      message:
        "[[consultation-request|in_person|2026-04-02|09:00]] I'd like to book an in-person consultation with Lili on April 2 at 9:00 AM.",
      inquiryActionLabel: "Book a consultation",
      topicLabels: ["Pricing"],
      threadUrl: "https://smoac.com/client-dashboard?tab=messages&c=abc",
    });

    assert.equal(
      mail.subject,
      "Welcome to SMOAC — Lili has your request"
    );
    assert.match(mail.text, /Hi Frida/);
    assert.match(mail.text, /Welcome to SMOAC/);
    assert.match(mail.text, /Lili has the request you just sent/);
    assert.match(mail.text, /Topics: Pricing/);
    assert.match(mail.text, /I'd like to book an in-person consultation with Lili/);
    assert.doesNotMatch(mail.text, /\[\[consultation-request/);
    assert.match(mail.html, /View your message/);
    assert.match(
      mail.html,
      /href="https:\/\/smoac\.com\/client-dashboard\?tab=messages&amp;c=abc"/
    );
    assert.doesNotMatch(mail.html, /\[\[consultation-request/);
  });

  it("places the specialist profile photo to the left of the business name", () => {
    const photo = "https://cdn.example.com/otg.jpg";
    const mail = buildClientInquiryWelcomeEmail({
      to: "lili@example.com",
      firstName: "Lili",
      specialistName: "OTG Strength & Performance",
      specialistAvatarUrl: photo,
      message: "I'm interested in Free first session, Pricing.",
      inquiryActionLabel: "Inquiry",
      topicLabels: ["Free first session", "Pricing"],
      threadUrl: "https://smoac.com/client-dashboard?tab=messages&c=abc",
    });

    assert.match(
      mail.html,
      new RegExp(
        `>To</span>[\\s\\S]{0,700}src="${photo.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}"[\\s\\S]{0,400}OTG Strength &amp; Performance`
      )
    );
    assert.match(mail.html, /border-radius:20px/);
  });

  it("omits a photo that is not a public https URL", () => {
    const mail = buildClientInquiryWelcomeEmail({
      to: "lili@example.com",
      firstName: "Lili",
      specialistName: "OTG Strength & Performance",
      specialistAvatarUrl: "data:image/jpeg;base64,abc",
      message: "Pricing please.",
      topicLabels: ["Pricing"],
      threadUrl: "https://smoac.com/client-dashboard?tab=messages",
    });

    assert.doesNotMatch(mail.html, /data:image/);
    assert.match(mail.html, /OTG Strength &amp; Performance/);
  });
});
