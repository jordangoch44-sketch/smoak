import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  canEditSpecialistInterviewBeat,
  firstBeatIdForSection,
  getSpecialistInterviewBeatError,
  getSpecialistInterviewResumeBeatId,
  isLastAccountInterviewBeat,
  listSpecialistInterviewBeats,
  resolveSpecialistInterviewBeatId,
} from "@/lib/specialist-onboarding-interview";
import {
  getSpecialistOnboardingAuthGaps,
  getSpecialistOnboardingMissingFields,
  getSpecialistOnboardingResumeStep,
} from "@/lib/specialist-onboarding-validation";
import {
  INITIAL_SPECIALIST_ONBOARDING_STATE,
  type SpecialistOnboardingState,
} from "@/types/specialist-application";

const BIO =
  "I help clients build strength with clear programming and steady progress.";

function readyState(
  overrides: Partial<SpecialistOnboardingState> = {}
): SpecialistOnboardingState {
  return {
    ...INITIAL_SPECIALIST_ONBOARDING_STATE,
    professionalType: "personal-trainer",
    fullName: "Jordan Lee",
    gender: "female",
    displayName: "Lee Training",
    headline: "Strength coach",
    email: "jordan@example.com",
    password: "password1",
    phone: "5551234567",
    serviceType: "in-person",
    zipCode: "92128",
    specialties: ["Strength"],
    bio: BIO,
    trainingOptions: ["one-on-one"],
    pricing: {
      ...INITIAL_SPECIALIST_ONBOARDING_STATE.pricing,
      oneOnOnePriceMin: "80",
      oneOnOnePriceMax: "120",
    },
    media: {
      ...INITIAL_SPECIALIST_ONBOARDING_STATE.media,
      profilePhotoUrl: "data:image/jpeg;base64,abc",
      trainingVideoUrls: "data:image/jpeg;base64,cover",
    },
    ...overrides,
    ...(overrides.pricing
      ? {
          pricing: {
            ...INITIAL_SPECIALIST_ONBOARDING_STATE.pricing,
            ...overrides.pricing,
          },
        }
      : {}),
    ...(overrides.media
      ? {
          media: {
            ...INITIAL_SPECIALIST_ONBOARDING_STATE.media,
            ...overrides.media,
          },
        }
      : {}),
  };
}

function labels(state: SpecialistOnboardingState, skipPassword = false) {
  return getSpecialistOnboardingMissingFields(state, { skipPassword }).map(
    (field) => field.label
  );
}

describe("specialist onboarding required fields", () => {
  it("lists every required gap on a blank draft", () => {
    assert.deepEqual(labels(INITIAL_SPECIALIST_ONBOARDING_STATE), [
      "Professional type",
      "Full name",
      "Gender",
      "Business name",
      "Professional title",
      "Valid email",
      "Password (8+ characters)",
      "Phone number",
      "Profile photo",
      "Cover photo",
      "Service type",
      "Primary ZIP code",
      "Specialties",
      "Short bio (about 40+ characters)",
      "Session price range (e.g. $80–$120)",
    ]);
  });

  it("accepts a completed in-person application", () => {
    assert.deepEqual(labels(readyState()), []);
    assert.equal(getSpecialistOnboardingResumeStep(readyState()), 6);
  });

  it("does not require a ZIP when sessions are virtual", () => {
    const state = readyState({ serviceType: "virtual", zipCode: "" });
    assert.deepEqual(labels(state), []);
  });

  it("still requires a ZIP for in-person and hybrid sessions", () => {
    assert.ok(labels(readyState({ zipCode: "921" })).includes("Primary ZIP code"));
    assert.ok(
      labels(readyState({ serviceType: "both", zipCode: "" })).includes(
        "Primary ZIP code"
      )
    );
  });

  it("skips the password once an account already exists", () => {
    const state = readyState({ password: "" });
    assert.ok(labels(state).includes("Password (8+ characters)"));
    assert.deepEqual(labels(state, true), []);
    assert.deepEqual(
      getSpecialistOnboardingAuthGaps(state, { skipPassword: true }),
      []
    );
  });

  it("keeps auth gaps to email and password", () => {
    assert.deepEqual(
      getSpecialistOnboardingAuthGaps(INITIAL_SPECIALIST_ONBOARDING_STATE),
      [
        { step: 2, label: "Valid email" },
        { step: 2, label: "Password (8+ characters)" },
      ]
    );
    assert.deepEqual(
      getSpecialistOnboardingAuthGaps(
        readyState({ email: "not-an-email", password: "short" })
      ).map((gap) => gap.label),
      ["Valid email", "Password (8+ characters)"]
    );
  });

  it("resumes at the first incomplete step and will not skip ahead", () => {
    const state = readyState({ specialties: [], bio: "Too short." });
    assert.equal(getSpecialistOnboardingResumeStep(state), 4);
    assert.equal(
      getSpecialistOnboardingResumeStep(state, { savedStep: 6 }),
      4
    );
    assert.equal(
      getSpecialistOnboardingResumeStep(state, { savedStep: 2 }),
      2
    );
  });

  it("requires at least one cover photo", () => {
    assert.ok(
      labels(
        readyState({
          media: {
            ...INITIAL_SPECIALIST_ONBOARDING_STATE.media,
            profilePhotoUrl: "data:image/jpeg;base64,abc",
            trainingVideoUrls: "",
          },
        })
      ).includes("Cover photo")
    );
  });

  it("rejects a bio under 40 characters and a one-sided price", () => {
    assert.ok(
      labels(readyState({ bio: "Short bio." })).includes(
        "Short bio (about 40+ characters)"
      )
    );
    assert.ok(
      labels(
        readyState({
          pricing: {
            ...INITIAL_SPECIALIST_ONBOARDING_STATE.pricing,
            oneOnOnePriceMin: "80",
            oneOnOnePriceMax: "",
          },
        })
      ).includes("Session price range (e.g. $80–$120)")
    );
  });
});

describe("specialist onboarding interview", () => {
  it("folds retired screens onto the current path", () => {
    assert.equal(resolveSpecialistInterviewBeatId("gender"), "full-name");
    assert.equal(
      resolveSpecialistInterviewBeatId("professional-title"),
      "business-name"
    );
    assert.equal(resolveSpecialistInterviewBeatId("password"), "email");
    assert.equal(resolveSpecialistInterviewBeatId("website"), "preview");
    assert.equal(resolveSpecialistInterviewBeatId("instagram"), "preview");
    assert.equal(resolveSpecialistInterviewBeatId("certifications"), "bio");
    assert.equal(resolveSpecialistInterviewBeatId("  photo  "), "photo");
    assert.equal(resolveSpecialistInterviewBeatId("retired-screen"), null);
    assert.equal(resolveSpecialistInterviewBeatId(""), null);
  });

  it("shows the facility pin only for in-person work", () => {
    const ids = (serviceType: "in-person" | "virtual" | "both" | "") =>
      listSpecialistInterviewBeats({ serviceType }).map((beat) => beat.id);

    assert.ok(ids("in-person").includes("street"));
    assert.ok(ids("both").includes("street"));
    assert.equal(ids("virtual").includes("street"), false);
    assert.equal(ids("").includes("street"), false);
  });

  it("does not require a location beat for virtual sessions", () => {
    const location = listSpecialistInterviewBeats({
      serviceType: "virtual",
    }).find((beat) => beat.id === "location");
    assert.ok(location);
    const state = readyState({ serviceType: "virtual", zipCode: "" });
    assert.equal(
      getSpecialistInterviewBeatError(location, state, {
        serviceType: "virtual",
      }),
      null
    );
  });

  it("checks the password confirmation on the sign-in beat", () => {
    const email = listSpecialistInterviewBeats().find(
      (beat) => beat.id === "email"
    );
    assert.ok(email);
    const state = readyState();
    assert.equal(
      getSpecialistInterviewBeatError(email, state, {}, "different"),
      "Passwords do not match."
    );
    assert.equal(
      getSpecialistInterviewBeatError(email, state, {}, state.password),
      null
    );
    assert.equal(
      getSpecialistInterviewBeatError(
        email,
        readyState({ password: "" }),
        { skipPassword: true },
        ""
      ),
      null
    );
  });

  it("resumes on the saved beat when it is still reachable", () => {
    const state = readyState({
      phone: "",
      media: {
        ...INITIAL_SPECIALIST_ONBOARDING_STATE.media,
        profilePhotoUrl: "",
      },
    });
    assert.equal(getSpecialistInterviewResumeBeatId(state), "phone");
    assert.equal(
      getSpecialistInterviewResumeBeatId(state, { savedBeatId: "email" }),
      "email"
    );
    assert.equal(
      getSpecialistInterviewResumeBeatId(state, { savedBeatId: "preview" }),
      "phone"
    );
    assert.equal(
      getSpecialistInterviewResumeBeatId(state, { savedBeatId: "gender" }),
      "full-name"
    );
  });

  it("blocks the photo beat until a cover photo is added", () => {
    const photo = listSpecialistInterviewBeats().find(
      (beat) => beat.id === "photo"
    );
    assert.ok(photo);
    assert.equal(
      getSpecialistInterviewBeatError(
        photo,
        readyState({
          media: {
            ...INITIAL_SPECIALIST_ONBOARDING_STATE.media,
            profilePhotoUrl: "data:image/jpeg;base64,abc",
            trainingVideoUrls: "",
          },
        })
      ),
      "Add a cover photo."
    );
    assert.equal(getSpecialistInterviewBeatError(photo, readyState()), null);
  });

  it("treats the profile photo as the last account beat", () => {
    assert.equal(isLastAccountInterviewBeat("photo"), true);
    assert.equal(isLastAccountInterviewBeat("phone"), false);
    assert.equal(isLastAccountInterviewBeat("preview"), false);
    assert.equal(firstBeatIdForSection(5), "bio");
    assert.equal(firstBeatIdForSection(6), "preview");
  });

  it("lets the trail reopen only completed beats", () => {
    const incomplete = readyState({
      specialties: [],
      bio: "",
    });
    assert.equal(
      canEditSpecialistInterviewBeat("location", "specialties", incomplete),
      true
    );
    assert.equal(
      canEditSpecialistInterviewBeat("bio", "specialties", incomplete),
      false
    );
    assert.equal(
      canEditSpecialistInterviewBeat("specialties", "specialties", incomplete),
      false
    );
    assert.equal(
      canEditSpecialistInterviewBeat(
        "street",
        "location",
        readyState({ specialties: [], bio: "" })
      ),
      false
    );

    const finished = readyState();
    assert.equal(
      canEditSpecialistInterviewBeat("specialties", "preview", finished),
      true
    );
    assert.equal(
      canEditSpecialistInterviewBeat("bio", "specialties", finished),
      true
    );
    assert.equal(
      canEditSpecialistInterviewBeat("preview", "specialties", finished),
      true
    );
    assert.equal(
      canEditSpecialistInterviewBeat("preview", "preview", finished),
      false
    );
  });
});
