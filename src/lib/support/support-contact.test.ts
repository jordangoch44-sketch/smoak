import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { SUPPORT_EMAIL } from "@/lib/site-contact";
import {
  buildSupportContactEmail,
  validateSupportContact,
} from "@/lib/support/support-contact";

describe("support contact form", () => {
  it("routes a help message to the support inbox", () => {
    const mail = buildSupportContactEmail({
      name: "Jordan",
      email: "jordan@example.com",
      subject: "Account access",
      message: "I cannot sign in to my client account.",
    });
    assert.equal(mail.to, SUPPORT_EMAIL);
    assert.equal(mail.replyTo, "jordan@example.com");
    assert.equal(mail.kind, "support_contact");
    assert.match(mail.text, /jordan@example.com/);
    assert.match(mail.text, /I cannot sign in/);
  });

  it("rejects a short message and ignores a filled honeypot", () => {
    const invalid = validateSupportContact({
      name: "Jordan",
      email: "jordan@example.com",
      message: "hi",
    });
    assert.equal(invalid.ok, false);

    const bot = validateSupportContact({
      name: "Jordan",
      email: "jordan@example.com",
      message: "This is a real looking note.",
      companyWebsite: "https://spam.example",
    });
    assert.equal(bot.ok, true);
    assert.equal("ignored" in bot && bot.ignored, true);
  });
});
