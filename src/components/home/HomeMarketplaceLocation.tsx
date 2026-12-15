"use client";

import { useRef, useState } from "react";
import { FastActivateButton } from "@/components/ui/FastActivateButton";
import { LocationMarkIcon } from "@/components/ui/icons";
import { useUserLocation } from "@/hooks/useUserLocation";
import { completeGeolocationAsync } from "@/lib/user-location-store";
import { cn } from "@/lib/utils";

/**
 * Location control under the marketplace search bar.
 * Asks for the device location, then shows the saved place.
 */
export function HomeMarketplaceLocation() {
  const buttonRef = useRef<HTMLButtonElement>(null);
  const { hasLocation, pillLabel, isPanelOpen, toggleLocationPanel } =
    useUserLocation();
  const [finding, setFinding] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function askForLocation() {
    setError(null);
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setError("Location is unavailable on this device.");
      return;
    }

    setFinding(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        void (async () => {
          try {
            const result = await completeGeolocationAsync(
              position.coords.latitude,
              position.coords.longitude
            );
            if (!result.ok) setError(result.message);
          } catch {
            setError("Couldn’t finish locating you. Enter your ZIP instead.");
          } finally {
            setFinding(false);
          }
        })();
      },
      (geoError) => {
        setFinding(false);
        if (geoError.code === geoError.PERMISSION_DENIED) {
          setError("Location access was denied. You can enter a ZIP instead.");
          return;
        }
        if (geoError.code === geoError.TIMEOUT) {
          setError("Location timed out. Try again.");
          return;
        }
        setError("Couldn’t read your location. Try again.");
      },
      {
        enableHighAccuracy: true,
        timeout: 20_000,
        maximumAge: 0,
      }
    );
  }

  function activate() {
    if (finding) return;
    if (hasLocation) {
      if (buttonRef.current) {
        toggleLocationPanel(buttonRef.current);
      }
      return;
    }
    askForLocation();
  }

  const label = finding ? "Finding…" : hasLocation ? pillLabel : "Use location";

  return (
    <div className="home-marketplace-location">
      <FastActivateButton
        ref={buttonRef}
        className={cn(
          "home-marketplace-location__btn",
          !hasLocation && "home-marketplace-location__btn--prompt",
          hasLocation && "home-marketplace-location__btn--set",
          isPanelOpen && "home-marketplace-location__btn--open"
        )}
        onActivate={activate}
        disabled={finding}
        aria-busy={finding || undefined}
        aria-expanded={hasLocation ? isPanelOpen : undefined}
        aria-haspopup={hasLocation ? "dialog" : undefined}
        aria-label={
          finding
            ? "Finding your location"
            : hasLocation
              ? `Location ${pillLabel}. Tap to change`
              : "Use location for nearby specialists"
        }
      >
        <LocationMarkIcon className="home-marketplace-location__icon" />
        <span className="home-marketplace-location__label">{label}</span>
      </FastActivateButton>
      {error ? (
        <p className="home-marketplace-location__error" role="status">
          {error}
        </p>
      ) : null}
    </div>
  );
}
