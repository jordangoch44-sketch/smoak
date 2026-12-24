import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { SUPPORT_EMAIL } from "@/lib/site-contact";
import { buildSpecialistWelcomeHelpEmail } from "@/lib/email/specialist-welcome-help-email";
import {
  SMOAC_WELCOME_HELP_ACK_BODY,
  shouldAcknowledgeSmoacWelcomeHelp,
} from "@/lib/inquiry/smoac-welcome-thread";

describe("SMOAC Team help replies", () => {
  it("acks until the team has already confirmed", () => {
    assert.equal(shouldAcknowledgeSmoacWelcomeHelp(undefined), true);
    assert.equal(
      shouldAcknowledgeSmoacWelcomeHelp(
        "We’ll only send this once. Reply here if you need help."
      ),
      true
    );
    assert.equal(
      shouldAcknowledgeSmoacWelcomeHelp(SMOAC_WELCOME_HELP_ACK_BODY),
      false
    );
    assert.equal(
      shouldAcknowledgeSmoacWelcomeHelp("Photos go in Edit Profile."),
      true
    );
  });

  it("emails support with Reply-To set to the specialist", () => {
    const mail = buildSpecialistWelcomeHelpEmail({
      specialistName: "Test Business Name",
      specialistEmail: "coach@example.com",
      specialistId: "listing-1",
      message: "Help",
    });
    assert.equal(mail.to, SUPPORT_EMAIL);
    assert.equal(mail.replyTo, "coach@example.com");
    assert.equal(mail.kind, "specialist_welcome_help");
    assert.match(mail.subject, /Test Business Name/);
    assert.match(mail.text, /Help/);
    assert.match(mail.html, /coach@example.com/);
  });
});
