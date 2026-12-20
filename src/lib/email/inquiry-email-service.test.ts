import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildInquiryReceivedEmail } from "@/lib/email/inquiry-email-service";

describe("inquiry notification direct email", () => {
  it("opens a mail draft from the button instead of a smoac.com page", () => {
    const mail = buildInquiryReceivedEmail({
      to: "coach@example.com",
      kind: "inquiry_specialist",
      recipientFirstName: "Jordan",
      senderName: "Yash",
      message: "Are you taking new clients?",
      threadPath: "https://smoac.com/specialist-dashboard?tab=inquiries&c=abc",
      directEmail: "yash@example.com",
    });

    const href = "mailto:yash@example.com?subject=Message%20for%20Yash";
    assert.match(mail.text, new RegExp(href.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
    assert.match(mail.html, /Email client directly/);
    assert.match(
      mail.html,
      new RegExp(`href="${href.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}"`)
    );
    assert.doesNotMatch(mail.html, /\/inquiry\/mail\//);
    assert.doesNotMatch(mail.text, /\/inquiry\/mail\//);
  });
});
