import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildClientSaveWelcomeEmail } from "@/lib/email/client-save-welcome-email";

describe("save signup welcome", () => {
  it("welcomes the new client and names the specialist they saved", () => {
    const mail = buildClientSaveWelcomeEmail({
      to: "frida@example.com",
      firstName: "Frida",
      specialistName: "OTG Strength & Performance",
      profileUrl: "https://smoac.com/trainers/otg-strength",
    });

    assert.equal(
      mail.subject,
      "Welcome to SMOAC — you saved OTG Strength & Performance"
    );
    assert.match(mail.text, /Hi Frida/);
    assert.match(mail.text, /Welcome to SMOAC — your account is ready/);
    assert.match(mail.text, /You saved OTG Strength & Performance/);
    assert.match(mail.html, /You saved OTG Strength &amp; Performance/);
    assert.match(mail.html, /href="https:\/\/smoac\.com\/trainers\/otg-strength"/);
  });

  it("places the specialist profile photo beside the saved name", () => {
    const photo = "https://cdn.example.com/otg.jpg";
    const mail = buildClientSaveWelcomeEmail({
      to: "lili@example.com",
      firstName: "Lili",
      specialistName: "OTG Strength & Performance",
      specialistAvatarUrl: photo,
      profileUrl: "https://smoac.com/trainers/otg-strength",
    });

    assert.match(
      mail.html,
      new RegExp(
        `>Saved</span>[\\s\\S]{0,700}src="${photo.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}"[\\s\\S]{0,400}OTG Strength &amp; Performance`
      )
    );
  });
});
