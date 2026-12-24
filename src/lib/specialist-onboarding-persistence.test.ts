import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { applicationToPreviewTrainer } from "@/lib/application-to-trainer";
import {
  pickPreferredSpecialistApplication,
  specialistApplicationForStorage,
  specialistApplicationFromRow,
  specialistApplicationToRow,
} from "@/lib/applications/specialist-applications-db";
import { DEV_SPECIALIST_CREDENTIALS } from "@/lib/dev-auth";
import {
  buildServiceAreaZipCodes,
  deriveWillingToTravel,
} from "@/lib/specialist-application-fields";
import {
  loadSpecialistOnboardingDraftRecord,
  mergeRemoteSpecialistOnboardingDraft,
  parseSpecialistOnboardingDraftRecord,
  persistSpecialistOnboardingDraft,
  saveSpecialistApplication,
} from "@/lib/specialist-application-storage";
import { applicationPricingFromRange } from "@/lib/session-price";
import {
  ApplicationSubmitError,
  assertCanSubmitSpecialistApplication,
} from "@/lib/specialist-application-validation";
import { shouldResumeIncompleteSpecialistOnboarding } from "@/lib/specialist-onboarding-resume";
import {
  INITIAL_SPECIALIST_ONBOARDING_STATE,
  type SpecialistApplication,
  type SpecialistOnboardingState,
} from "@/types/specialist-application";
import type { SpecialistApplicationRow } from "@/types/database";

delete process.env.NEXT_PUBLIC_SUPABASE_URL;
delete process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

const memory = new Map<string, string>();
Object.defineProperty(globalThis, "window", {
  configurable: true,
  value: {
    localStorage: {
      getItem(key: string) {
        return memory.has(key) ? memory.get(key)! : null;
      },
      setItem(key: string, value: string) {
        memory.set(key, String(value));
      },
      removeItem(key: string) {
        memory.delete(key);
      },
    },
    setTimeout: globalThis.setTimeout.bind(globalThis),
    clearTimeout: globalThis.clearTimeout.bind(globalThis),
  },
});

const PHOTO = "https://cdn.example.com/jordan.jpg";
const ORIGINAL = "data:image/jpeg;base64,ORIGINAL";
const CROPPED = "data:image/jpeg;base64,CROPPED";

function application(
  overrides: Partial<SpecialistApplication> &
    Pick<SpecialistApplication, "id" | "email" | "profileStatus">
): SpecialistApplication {
  return {
    ...INITIAL_SPECIALIST_ONBOARDING_STATE,
    submittedAt: "2026-06-01T00:00:00.000Z",
    updatedAt: "2026-06-01T00:00:00.000Z",
    password: "should-not-persist",
    fullName: "Jordan Lee",
    displayName: "Lee Training",
    ...overrides,
  };
}

function row(
  overrides: Partial<SpecialistApplicationRow> &
    Pick<SpecialistApplicationRow, "id" | "email" | "profile_status">
): SpecialistApplicationRow {
  return {
    user_id: "user-1",
    application_data: {},
    submitted_at: "2026-06-01T00:00:00.000Z",
    updated_at: "2026-06-02T00:00:00.000Z",
    ...overrides,
  };
}

describe("specialist onboarding draft restore", () => {
  it("ignores corrupt drafts and keeps the saved screen", () => {
    assert.equal(parseSpecialistOnboardingDraftRecord(null), null);
    assert.equal(parseSpecialistOnboardingDraftRecord("draft"), null);
    assert.equal(parseSpecialistOnboardingDraftRecord([]), null);

    const loaded = parseSpecialistOnboardingDraftRecord({
      fullName: "Jordan Lee",
      wizardStep: Number.NaN,
      wizardBeatId: "  photo  ",
    });
    assert.ok(loaded);
    assert.equal(loaded.wizardStep, null);
    assert.equal(loaded.wizardBeatId, "photo");
    assert.equal(loaded.state.fullName, "Jordan Lee");
    assert.equal(loaded.state.media.profilePhotoUrl, "");
    assert.equal(typeof loaded.state.pricing.oneOnOnePriceMin, "string");
  });

  it("fills both ends of a legacy single session price", () => {
    const loaded = parseSpecialistOnboardingDraftRecord({
      pricing: { oneOnOnePrice: "$90" },
    });
    assert.equal(loaded?.state.pricing.oneOnOnePriceMin, "$90");
    assert.equal(loaded?.state.pricing.oneOnOnePriceMax, "$90");
    assert.equal(loaded?.state.pricing.sessionDuration, "");
  });

  it("keeps the password and cropped photo, and drops the original data URL", () => {
    const state: SpecialistOnboardingState = {
      ...INITIAL_SPECIALIST_ONBOARDING_STATE,
      email: "jordan@example.com",
      password: "password1",
      media: {
        ...INITIAL_SPECIALIST_ONBOARDING_STATE.media,
        profilePhotoUrl: CROPPED,
        profilePhotoOriginalUrl: ORIGINAL,
      },
    };
    persistSpecialistOnboardingDraft(state, {
      wizardStep: 2,
      wizardBeatId: "phone",
    });
    const loaded = loadSpecialistOnboardingDraftRecord();
    assert.ok(loaded);
    assert.equal(loaded.state.password, "password1");
    assert.equal(loaded.state.media.profilePhotoUrl, CROPPED);
    assert.equal(loaded.state.media.profilePhotoOriginalUrl, "");
    assert.equal(loaded.wizardStep, 2);
    assert.equal(loaded.wizardBeatId, "phone");

    const remoteOriginal: SpecialistOnboardingState = {
      ...state,
      media: {
        ...state.media,
        profilePhotoOriginalUrl: PHOTO,
      },
    };
    persistSpecialistOnboardingDraft(remoteOriginal);
    assert.equal(
      loadSpecialistOnboardingDraftRecord()?.state.media.profilePhotoOriginalUrl,
      PHOTO
    );
  });

  it("keeps the local profile photo when remote progress stripped the data URL", () => {
    const local: SpecialistOnboardingState = {
      ...INITIAL_SPECIALIST_ONBOARDING_STATE,
      email: "jordan@example.com",
      password: "password1",
      media: {
        ...INITIAL_SPECIALIST_ONBOARDING_STATE.media,
        profilePhotoUrl: CROPPED,
        trainingVideoUrls: PHOTO,
      },
    };
    const remote: SpecialistOnboardingState = {
      ...local,
      password: "",
      bio: "Remote bio that is long enough to keep.",
      media: {
        ...local.media,
        profilePhotoUrl: "",
        trainingVideoUrls: "",
      },
    };
    const merged = mergeRemoteSpecialistOnboardingDraft(local, remote);
    assert.equal(merged.media.profilePhotoUrl, CROPPED);
    assert.equal(merged.media.trainingVideoUrls, PHOTO);
    assert.equal(merged.password, "password1");
    assert.equal(merged.bio, "Remote bio that is long enough to keep.");
  });

  it("stores the high end of an inverted session range on the legacy price field", () => {
    const next = applicationPricingFromRange(
      "150",
      "80",
      INITIAL_SPECIALIST_ONBOARDING_STATE.pricing
    );
    assert.equal(next.oneOnOnePrice, "150");
  });
});

describe("specialist application storage shape", () => {
  it("strips the password and lowercases the email before a row is written", () => {
    const stored = specialistApplicationForStorage(
      application({
        id: "app-1",
        email: " Jordan@Example.com ",
        profileStatus: "PENDING_APPROVAL",
        password: "secret-991",
        offersFreeFirstSession: false,
      })
    );
    assert.equal(stored.password, "");
    assert.equal(stored.offersFreeFirstSession, false);

    const saved = specialistApplicationToRow(stored);
    assert.equal(saved.email, "jordan@example.com");
    assert.equal(saved.profile_status, "PENDING_APPROVAL");
    const blob = saved.application_data as Record<string, unknown>;
    assert.equal("password" in blob, false);
    assert.equal("email" in blob, false);
    assert.equal(blob.offersFreeFirstSession, false);
    assert.equal(JSON.stringify(saved).includes("secret-991"), false);
  });

  it("keeps an explicit free-first-session off, and treats a missing flag as on", () => {
    const explicit = specialistApplicationFromRow(
      row({
        id: "app-off",
        email: "off@example.com",
        profile_status: "PENDING_APPROVAL",
        application_data: { offersFreeFirstSession: false, password: "nope" },
      })
    );
    assert.equal(explicit.offersFreeFirstSession, false);
    assert.equal(explicit.password, "");

    const legacy = specialistApplicationFromRow(
      row({
        id: "app-legacy",
        email: "legacy@example.com",
        profile_status: "APPROVED",
        application_data: { fullName: "Legacy Coach" },
      })
    );
    assert.equal(legacy.offersFreeFirstSession, true);
    assert.equal(legacy.fullName, "Legacy Coach");
    assert.equal(typeof legacy.pricing.oneOnOnePrice.replace, "function");
  });

  it("rebuilds a price range from the old single rate", () => {
    const restored = specialistApplicationFromRow(
      row({
        id: "app-price",
        email: "price@example.com",
        profile_status: "PENDING_APPROVAL",
        application_data: { pricing: { oneOnOnePrice: "100" } },
      })
    );
    assert.equal(restored.pricing.oneOnOnePriceMin, "100");
    assert.equal(restored.pricing.oneOnOnePriceMax, "100");
  });

  it("prefers approved, then pending, then the newest row", () => {
    assert.equal(pickPreferredSpecialistApplication([]), null);

    const approved = application({
      id: "approved",
      email: "same@example.com",
      profileStatus: "APPROVED",
      updatedAt: "2026-01-01T00:00:00.000Z",
    });
    const pending = application({
      id: "pending",
      email: "same@example.com",
      profileStatus: "PENDING_APPROVAL",
      updatedAt: "2026-08-01T00:00:00.000Z",
    });
    const rejectedOld = application({
      id: "rejected-old",
      email: "same@example.com",
      profileStatus: "REJECTED",
      updatedAt: "2026-03-01T00:00:00.000Z",
    });
    const rejectedNew = application({
      id: "rejected-new",
      email: "same@example.com",
      profileStatus: "REJECTED",
      updatedAt: "2026-04-01T00:00:00.000Z",
    });

    assert.equal(
      pickPreferredSpecialistApplication([pending, approved, rejectedNew])?.id,
      "approved"
    );
    assert.equal(
      pickPreferredSpecialistApplication([rejectedOld, pending])?.id,
      "pending"
    );
    assert.equal(
      pickPreferredSpecialistApplication([rejectedOld, rejectedNew])?.id,
      "rejected-new"
    );
  });
});

describe("specialist submit gate and resume", () => {
  it("blocks an approved account and allows a pending or rejected one", () => {
    saveSpecialistApplication(
      application({
        id: "approved-user",
        email: "Approved.User@Example.com",
        userId: "user-approved",
        profileStatus: "APPROVED",
        updatedAt: "2026-01-01T00:00:00.000Z",
      })
    );
    saveSpecialistApplication(
      application({
        id: "pending-user",
        email: "Approved.User@Example.com",
        userId: "user-approved",
        profileStatus: "PENDING_APPROVAL",
        updatedAt: "2026-08-01T00:00:00.000Z",
      })
    );
    assert.throws(
      () => assertCanSubmitSpecialistApplication("approved.user@example.com"),
      (error: unknown) => {
        assert.ok(error instanceof ApplicationSubmitError);
        assert.match(error.message, /already approved/);
        return true;
      }
    );
    assert.throws(
      () =>
        assertCanSubmitSpecialistApplication(
          "other@example.com",
          "user-approved"
        ),
      ApplicationSubmitError
    );

    saveSpecialistApplication(
      application({
        id: "pending-only",
        email: "pending.only@example.com",
        userId: "user-pending",
        profileStatus: "PENDING_APPROVAL",
      })
    );
    saveSpecialistApplication(
      application({
        id: "rejected-only",
        email: "rejected.only@example.com",
        userId: "user-rejected",
        profileStatus: "REJECTED",
      })
    );
    assert.doesNotThrow(() =>
      assertCanSubmitSpecialistApplication("pending.only@example.com")
    );
    assert.doesNotThrow(() =>
      assertCanSubmitSpecialistApplication(
        "rejected.only@example.com",
        "user-rejected"
      )
    );
    assert.doesNotThrow(() =>
      assertCanSubmitSpecialistApplication("brand-new@example.com", "user-new")
    );
  });

  it("sends an unfinished specialist back to onboarding and keeps everyone else out", () => {
    assert.equal(shouldResumeIncompleteSpecialistOnboarding(null), false);
    assert.equal(
      shouldResumeIncompleteSpecialistOnboarding({
        email: "client@example.com",
        userId: "user-client",
        role: "client",
      }),
      false
    );
    assert.equal(
      shouldResumeIncompleteSpecialistOnboarding(
        {
          email: "new.specialist@example.com",
          userId: "user-new-specialist",
          role: "specialist",
        },
        { applicationsHydrated: false }
      ),
      false
    );
    assert.equal(
      shouldResumeIncompleteSpecialistOnboarding({
        email: "new.specialist@example.com",
        userId: "user-new-specialist",
        role: "specialist",
      }),
      true
    );
    assert.equal(
      shouldResumeIncompleteSpecialistOnboarding({
        email: DEV_SPECIALIST_CREDENTIALS.email,
        userId: "demo-user",
        role: "specialist",
      }),
      false
    );

    saveSpecialistApplication(
      application({
        id: "draft-user",
        email: "draft.specialist@example.com",
        userId: "user-draft",
        profileStatus: "DRAFT",
      })
    );
    assert.equal(
      shouldResumeIncompleteSpecialistOnboarding({
        email: "draft.specialist@example.com",
        userId: "user-draft",
        role: "specialist",
      }),
      true
    );
    assert.equal(
      shouldResumeIncompleteSpecialistOnboarding({
        email: "pending.only@example.com",
        userId: "user-pending",
        role: "specialist",
      }),
      false
    );
    assert.equal(
      shouldResumeIncompleteSpecialistOnboarding({
        email: "approved.user@example.com",
        userId: "user-approved",
        role: "specialist",
      }),
      false
    );
  });
});

describe("specialist onboarding preview", () => {
  it("shows the entered price, photo, specialties, and virtual sessions", () => {
    const preview = applicationToPreviewTrainer({
      ...INITIAL_SPECIALIST_ONBOARDING_STATE,
      fullName: "Jordan Lee",
      displayName: "Lee Training",
      headline: "Strength coach",
      email: "jordan@example.com",
      password: "draft-secret-991",
      serviceType: "virtual",
      zipCode: "",
      specialties: ["Strength Coaching", "Not a specialty"],
      offersFreeFirstSession: false,
      pricing: {
        ...INITIAL_SPECIALIST_ONBOARDING_STATE.pricing,
        oneOnOnePriceMin: "80",
        oneOnOnePriceMax: "120",
      },
      media: {
        ...INITIAL_SPECIALIST_ONBOARDING_STATE.media,
        profilePhotoUrl: PHOTO,
      },
    });

    assert.equal(preview.name, "Lee Training");
    assert.equal(preview.serviceType, "virtual");
    assert.equal(preview.pricePerSessionMin, 80);
    assert.equal(preview.pricePerSessionMax, 120);
    assert.equal(preview.pricePerSession, 120);
    assert.equal(preview.image, PHOTO);
    assert.deepEqual(preview.specialty, ["Strength Coaching"]);
    assert.equal(preview.offersFreeFirstSession, false);
    assert.equal(preview.verified, false);
    assert.equal(JSON.stringify(preview).includes("draft-secret-991"), false);
  });

  it("collects unique ZIP codes and a travel answer for the preview", () => {
    assert.deepEqual(
      buildServiceAreaZipCodes({
        zipCode: "92109",
        serviceAreaDescription: "Pacific Beach 92109 and North Park 92104",
      }),
      ["92109", "92104"]
    );
    assert.equal(deriveWillingToTravel("yes", ""), true);
    assert.equal(deriveWillingToTravel("no", "25 miles"), false);
    assert.equal(deriveWillingToTravel("", "10"), true);

    const preview = applicationToPreviewTrainer({
      ...INITIAL_SPECIALIST_ONBOARDING_STATE,
      displayName: "Lee Training",
      fullName: "Jordan Lee",
      serviceType: "in-person",
      zipCode: "92109",
      travelToClients: "yes",
      serviceAreaDescription: "Also 92104",
      pricing: {
        ...INITIAL_SPECIALIST_ONBOARDING_STATE.pricing,
        oneOnOnePriceMin: "80",
        oneOnOnePriceMax: "80",
      },
    });
    assert.equal(preview.willingToTravel, true);
    assert.deepEqual(preview.serviceAreaZipCodes, ["92109", "92104"]);
    assert.equal(preview.pricePerSessionMin, 80);
    assert.equal(preview.pricePerSessionMax, 80);
  });
});
