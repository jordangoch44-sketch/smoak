import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  clientProfileHeadingName,
  isMailboxHandleName,
} from "@/lib/profiles/client-profile-form";

describe("client profile heading", () => {
  it("shows the first name instead of the email handle", () => {
    assert.equal(
      clientProfileHeadingName({
        firstName: "Jordan",
        displayName: "jordangoch44",
        email: "jordangoch44@gmail.com",
      }),
      "Jordan"
    );
  });

  it("does not use a digit mailbox handle as the name", () => {
    assert.equal(
      isMailboxHandleName("jordangoch44", "jordangoch44@gmail.com"),
      true
    );
    assert.equal(
      clientProfileHeadingName({
        firstName: "jordangoch44",
        displayName: "jordangoch44",
        email: "jordangoch44@gmail.com",
      }),
      ""
    );
  });

  it("keeps a first name that matches a short mailbox", () => {
    assert.equal(
      clientProfileHeadingName({
        firstName: "Jordan",
        email: "jordan@gmail.com",
      }),
      "Jordan"
    );
  });
});
