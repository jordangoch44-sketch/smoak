"use client";

import { useEffect, useRef, useState } from "react";
import { FastActivateButton } from "@/components/ui/FastActivateButton";
import {
  SPECIALIST_SERVICE_TYPE_OPTIONS,
} from "@/types/specialist-service-area";
import { SpecialistPreciseLocationField } from "@/components/auth/specialist/SpecialistPreciseLocationField";
import { lookupZipPlace } from "@/lib/geo/zip-place-lookup";
import { previewLocalZipPlace } from "@/lib/geo/resolve-zip-place";
import { serviceTypeToDeliveryFlags } from "@/lib/specialist-service-area";
import { isValidZipCode, normalizeZipCode } from "@/lib/zip-to-marketplace-city";
import type { SpecialistOnboardingState } from "@/types/specialist-application";
import type { SpecialistServiceType } from "@/types/specialist-service-area";
import { cn } from "@/lib/utils";

export type SpecialistServiceAreaFocus =
  | "full"
  | "service-type"
  | "location"
  | "street"
  | "description";

interface SpecialistServiceAreaFieldsProps {
  state: SpecialistOnboardingState;
  onPatch: (partial: Partial<SpecialistOnboardingState>) => void;
  invalidFieldLabels?: string[];
  focus?: SpecialistServiceAreaFocus;
}

export function SpecialistServiceAreaFields({
  state,
  onPatch,
  invalidFieldLabels = [],
  focus = "full",
}: SpecialistServiceAreaFieldsProps) {
  const [zipLookupBusy, setZipLookupBusy] = useState(false);
  const [zipLookupError, setZipLookupError] = useState<string | null>(null);
  const lastResolvedZip = useRef("");

  const normalizedZip = normalizeZipCode(state.zipCode);
  const zipValid = isValidZipCode(normalizedZip);
  const wantsPreciseLocation =
    state.serviceType === "in-person" || state.serviceType === "both";
  const serviceTypeInvalid = invalidFieldLabels.includes("Service type");
  const zipInvalid =
    invalidFieldLabels.includes("Primary ZIP code") || Boolean(zipLookupError);
  const pinnedAddress =
    state.locationPrecision === "address" &&
    Boolean(state.facilityAddress.trim());

  useEffect(() => {
    if (!zipValid || normalizedZip === lastResolvedZip.current) return;

    let cancelled = false;
    setZipLookupBusy(true);
    setZipLookupError(null);

    void lookupZipPlace(normalizedZip).then((result) => {
      if (cancelled) return;
      setZipLookupBusy(false);
      if (!result) {
        return;
      }
      lastResolvedZip.current = normalizedZip;
      /* Keep pinned street coords — ZIP only fills city/state (+ coords when not pinned). */
      onPatch({
        zipCode: result.zip,
        city: result.city,
        state: result.state,
        ...(pinnedAddress
          ? {}
          : {
              latitude: result.latitude ?? null,
              longitude: result.longitude ?? null,
              locationPrecision: "zip" as const,
            }),
      });
    });

    return () => {
      cancelled = true;
    };
  }, [normalizedZip, zipValid, onPatch, pinnedAddress]);

  function handleZipChange(raw: string) {
    const digits = raw.replace(/\D/g, "").slice(0, 5);
    setZipLookupError(null);
    if (digits.length < 5) {
      lastResolvedZip.current = "";
      onPatch({ zipCode: digits });
      return;
    }

    const preview = previewLocalZipPlace(digits);
    if (preview?.placeName) {
      lastResolvedZip.current = digits;
      setZipLookupBusy(false);
      onPatch({
        zipCode: digits,
        city: preview.placeName,
        state: preview.state,
        ...(pinnedAddress
          ? {}
          : {
              latitude: preview.coordinates?.latitude ?? null,
              longitude: preview.coordinates?.longitude ?? null,
              locationPrecision: "zip" as const,
            }),
      });
      return;
    }

    onPatch({ zipCode: digits });
  }

  function selectServiceType(serviceType: SpecialistServiceType) {
    const flags = serviceTypeToDeliveryFlags(serviceType);
    if (serviceType === "virtual") {
      onPatch({
        serviceType,
        ...flags,
        facilityAddress: "",
        locationPrecision: "zip",
      });
      /* Re-resolve ZIP coords on next zip effect if needed */
      lastResolvedZip.current = "";
      return;
    }
    onPatch({ serviceType, ...flags });
  }

  async function clearPreciseLocation() {
    onPatch({
      facilityAddress: "",
      locationPrecision: "zip",
    });
    if (!zipValid) {
      onPatch({ latitude: null, longitude: null });
      return;
    }
    lastResolvedZip.current = "";
    const result = await lookupZipPlace(normalizedZip);
    if (!result) return;
    lastResolvedZip.current = normalizedZip;
    onPatch({
      facilityAddress: "",
      locationPrecision: "zip",
      city: result.city || state.city,
      state: result.state || state.state,
      latitude: result.latitude ?? null,
      longitude: result.longitude ?? null,
    });
  }

  const showServiceType = focus === "full" || focus === "service-type";
  const showStreet = focus === "full" || focus === "street";
  const showZip = focus === "full" || focus === "location";
  const showDescription = focus === "full" || focus === "description";

  return (
    <div className="login-fields specialist-service-area-fields">
      {showServiceType ? (
        <fieldset
          className={cn(
            "login-field specialist-service-area-fields__section",
            serviceTypeInvalid && "specialist-service-area-fields__section--error"
          )}
          data-wizard-field="service-type"
          data-wizard-invalid={serviceTypeInvalid ? "true" : undefined}
        >
          <legend className="sr-only">Service type</legend>
          <div
            className={cn(
              "wizard-pill-grid wizard-pill-grid--wide",
              serviceTypeInvalid && "wizard-pill-grid--error"
            )}
            role="radiogroup"
            aria-label="Service type"
            aria-required="true"
            aria-invalid={serviceTypeInvalid}
          >
            {SPECIALIST_SERVICE_TYPE_OPTIONS.map((option) => {
              const active = state.serviceType === option.value;
              return (
                <FastActivateButton
                  key={option.value}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onActivate={() => selectServiceType(option.value)}
                  className={cn(
                    "wizard-pill wizard-pill--touch",
                    active && "wizard-pill--active"
                  )}
                >
                  {option.label}
                </FastActivateButton>
              );
            })}
          </div>
          {serviceTypeInvalid ? (
            <p className="wizard-field-error" role="alert">
              Select in-person, virtual, or both.
            </p>
          ) : null}
        </fieldset>
      ) : null}

      {showStreet ? (
        wantsPreciseLocation ? (
          <SpecialistPreciseLocationField
            workAddress={state.facilityAddress}
            locationPrecision={
              state.locationPrecision === "address" ? "address" : "zip"
            }
            onDraftChange={(workAddress) => onPatch({ facilityAddress: workAddress })}
            onResolved={(value) =>
              onPatch({
                facilityAddress: value.workAddress,
                locationPrecision: "address",
                latitude: value.latitude,
                longitude: value.longitude,
                ...(value.zipCode ? { zipCode: value.zipCode } : {}),
                ...(value.city ? { city: value.city } : {}),
                ...(value.state ? { state: value.state } : {}),
              })
            }
            onCleared={() => {
              void clearPreciseLocation();
            }}
          />
        ) : state.serviceType === "virtual" ? (
          <p className="wizard-field-hint">
            Virtual coaches don&apos;t need a street address.
          </p>
        ) : null
      ) : null}

      {showZip ? (
        <fieldset
          className={cn(
            "login-field specialist-service-area-fields__section",
            zipInvalid &&
              "specialist-service-area-fields__section--error login-fields--error"
          )}
          data-wizard-field="zip"
          data-wizard-invalid={zipInvalid ? "true" : undefined}
        >
          <legend className="sr-only">Primary ZIP code</legend>
          <input
            className="login-field__input"
            value={state.zipCode}
            onChange={(e) => handleZipChange(e.target.value)}
            inputMode="numeric"
            pattern="[0-9]*"
            autoComplete="postal-code"
            placeholder="92129"
            maxLength={5}
            aria-label="Primary ZIP code"
            aria-invalid={zipInvalid || (state.zipCode.length === 5 && !zipValid)}
            aria-describedby="specialist-zip-hint"
            aria-required={state.serviceType !== "virtual"}
          />
          <p id="specialist-zip-hint" className="wizard-field-hint">
            {zipLookupBusy
              ? "Looking up your city…"
              : zipValid && state.city
                ? `Detected: ${state.city}, ${state.state}`
                : "5-digit US ZIP — we'll detect city and state."}
          </p>
          {zipLookupError ? (
            <p className="wizard-field-error" role="alert">
              {zipLookupError}
            </p>
          ) : zipInvalid ? (
            <p className="wizard-field-error" role="alert">
              Enter a valid 5-digit ZIP code.
            </p>
          ) : null}
        </fieldset>
      ) : null}

      {showDescription ? (
        <label className="login-field">
          <span className="sr-only">Service area description</span>
          <textarea
            className="login-field__input login-field__textarea"
            rows={3}
            value={state.serviceAreaDescription}
            onChange={(e) => onPatch({ serviceAreaDescription: e.target.value })}
            placeholder="I primarily serve San Diego, La Jolla, Del Mar, Carmel Valley, and Mira Mesa."
          />
        </label>
      ) : null}
    </div>
  );
}
