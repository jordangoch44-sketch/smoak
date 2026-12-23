"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import Cropper, { type Area, type Point } from "react-easy-crop";
import { createPortal } from "react-dom";
import { SmoacSavingMark } from "@/components/brand/SmoacSavingMark";
import { FreeformPhotoCropStage } from "@/components/media/FreeformPhotoCropStage";
import {
  getCroppedImageDataUrl,
  rotateImageDataUrl90,
} from "@/lib/media/crop-image";
import { useBlockingModalOpen } from "@/hooks/useBlockingModalOpen";
import type { ProfilePhotoCropSettings } from "@/types/specialist-application";
import { cn } from "@/lib/utils";
import "@/styles/profile-photo-cropper.css";

export interface ProfilePhotoCropperProps {
  imageSrc: string;
  initialCrop?: Point;
  initialZoom?: number;
  initialRotation?: number;
  aspect?: number;
  /** Unlocked crop box with drag handles. Used by client results photos. */
  freeform?: boolean;
  /** Circular mask for avatar preview (output file remains square). */
  cropShape?: "rect" | "round";
  title?: string;
  lead?: string;
  /** Slideshow crop keeps the hint in the shaded area under the frame. */
  leadPlacement?: "header" | "below-crop";
  stepBadge?: string;
  confirmLabel?: string;
  confirmingLabel?: string;
  /** Hide rotate / reset controls (slideshow framing). */
  hideToolbarExtras?: boolean;
  /**
   * Record the crop window and keep `imageSrc`.
   * Used by the slideshow so a later edit still has the original photo.
   */
  preserveSource?: boolean;
  /** Saved slideshow window, as percentages of the original. */
  initialCroppedAreaPercentages?: Area;
  className?: string;
  /** Extra controls shown with the crop, such as cover and pin. */
  actions?: ReactNode;
  onCancel: () => void;
  /**
   * Called after the crop is rendered.
   * May return a Promise — the modal stays open in a loading state until it settles.
   * Throw / reject to keep the crop open and show an error.
   */
  onSave: (
    croppedImageData: string,
    cropSettings: ProfilePhotoCropSettings,
    croppedAreaPixels: Area,
    rotation?: number,
    reportProgress?: (percent: number) => void
  ) => void | Promise<void>;
}

export function ProfilePhotoCropper({
  imageSrc,
  initialCrop = { x: 0, y: 0 },
  initialZoom = 1,
  initialRotation = 0,
  aspect = 1,
  freeform = false,
  cropShape = "rect",
  title = "Adjust Photo",
  lead = "Drag to reposition. Pinch or use the slider to zoom.",
  leadPlacement = "header",
  stepBadge,
  confirmLabel = "Confirm Crop",
  confirmingLabel = "Processing…",
  hideToolbarExtras = false,
  preserveSource = false,
  initialCroppedAreaPercentages,
  className,
  actions,
  onCancel,
  onSave,
}: ProfilePhotoCropperProps) {
  const [crop, setCrop] = useState<Point>(initialCrop);
  const [zoom, setZoom] = useState(initialZoom);
  const [rotation, setRotation] = useState(initialRotation);
  const [croppedArea, setCroppedArea] = useState<Area | null>(null);
  const [croppedAreaPixels, setCroppedAreaPixels] = useState<Area | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [workingSrc, setWorkingSrc] = useState(imageSrc);
  const [freeformPixels, setFreeformPixels] = useState<Area | null>(null);
  const [freeformResetKey, setFreeformResetKey] = useState(0);
  const [rotating, setRotating] = useState(false);
  const restoreKey = initialCroppedAreaPercentages
    ? [
        initialCroppedAreaPercentages.x,
        initialCroppedAreaPercentages.y,
        initialCroppedAreaPercentages.width,
        initialCroppedAreaPercentages.height,
      ].join(",")
    : "";

  useEffect(() => {
    if (!restoreKey) {
      setCrop(initialCrop);
      setZoom(initialZoom);
      setRotation(preserveSource ? 0 : initialRotation);
    }
    setWorkingSrc(imageSrc);
    setFreeformPixels(null);
    setError(null);
  }, [
    imageSrc,
    initialCrop.x,
    initialCrop.y,
    initialZoom,
    initialRotation,
    preserveSource,
    restoreKey,
  ]);

  const handleFreeformPixels = useCallback((pixels: Area | null) => {
    setFreeformPixels(pixels);
  }, []);

  useBlockingModalOpen(true);

  const onCropComplete = useCallback((area: Area, pixels: Area) => {
    setCroppedArea(area);
    setCroppedAreaPixels(pixels);
  }, []);

  function handleRotate90() {
    if (!freeform) {
      setRotation((prev) => (prev + 90) % 360);
      return;
    }
    if (saving || rotating) return;
    setRotating(true);
    setError(null);
    void rotateImageDataUrl90(workingSrc)
      .then((nextSrc) => {
        setWorkingSrc(nextSrc);
        setFreeformPixels(null);
      })
      .catch(() => {
        setError("Could not rotate this photo. Please try again.");
      })
      .finally(() => {
        setRotating(false);
      });
  }

  function handleReset() {
    setCrop({ x: 0, y: 0 });
    setZoom(1);
    setRotation(0);
    if (freeform) {
      setWorkingSrc(imageSrc);
      setFreeformPixels(null);
      setFreeformResetKey((key) => key + 1);
    }
  }

  function reportUploadProgress(percent: number) {
    if (!Number.isFinite(percent)) return;
    const next = Math.max(0, Math.min(100, Math.round(percent)));
    setUploadProgress((current) => (current === next ? current : next));
  }

  async function handleConfirm() {
    if (saving || rotating) return;
    if (freeform) {
      if (!freeformPixels) return;
    } else if (!croppedAreaPixels) {
      return;
    }
    if (!freeform && preserveSource && !croppedArea) return;
    setSaving(true);
    setUploadProgress(null);
    setError(null);
    try {
      if (freeform && freeformPixels) {
        const croppedImageData = await getCroppedImageDataUrl(
          workingSrc,
          freeformPixels,
          "image/jpeg",
          0.92,
          0
        );
        await onSave(
          croppedImageData,
          { x: 0, y: 0, zoom: 1 },
          freeformPixels,
          0,
          reportUploadProgress
        );
        return;
      }

      if (!croppedAreaPixels) return;

      if (preserveSource && croppedArea) {
        const round = (value: number) => Math.round(value * 10000) / 10000;
        await onSave(
          imageSrc,
          {
            x: crop.x,
            y: crop.y,
            zoom,
            areaX: round(croppedArea.x),
            areaY: round(croppedArea.y),
            areaWidth: round(croppedArea.width),
            areaHeight: round(croppedArea.height),
          },
          croppedAreaPixels,
          0,
          reportUploadProgress
        );
        return;
      }

      const croppedImageData = await getCroppedImageDataUrl(
        imageSrc,
        croppedAreaPixels,
        "image/jpeg",
        0.92,
        rotation
      );
      await onSave(
        croppedImageData,
        { x: crop.x, y: crop.y, zoom },
        croppedAreaPixels,
        rotation,
        reportUploadProgress
      );
    } catch (saveError) {
      setError(
        saveError instanceof Error
          ? saveError.message
          : "Could not save crop. Please try again."
      );
    } finally {
      setSaving(false);
      setUploadProgress(null);
    }
  }

  const modal = (
    <div
      className={cn(
        "profile-photo-cropper",
        freeform && "profile-photo-cropper--freeform",
        className
      )}
      role="dialog"
      aria-modal="true"
      aria-labelledby="profile-photo-crop-title"
    >
      <header
        className={cn(
          "profile-photo-cropper__header",
          leadPlacement === "below-crop" &&
            "profile-photo-cropper__header--compact"
        )}
      >
        <button
          type="button"
          className="profile-photo-cropper__close-btn"
          onClick={onCancel}
          disabled={saving}
          aria-label="Cancel and close"
        >
          ×
        </button>
        {stepBadge ? (
          <div className="profile-photo-cropper__badge-wrap">
            <span className="profile-photo-cropper__badge">{stepBadge}</span>
          </div>
        ) : null}
        <h2 id="profile-photo-crop-title" className="profile-photo-cropper__title">
          {title}
        </h2>
        {leadPlacement === "header" ? (
          <p className="profile-photo-cropper__lead">{lead}</p>
        ) : null}
      </header>

      <div className="profile-photo-cropper__stage">
        {freeform ? (
          <FreeformPhotoCropStage
            key={`${workingSrc}:${freeformResetKey}`}
            imageSrc={workingSrc}
            disabled={saving || rotating}
            onCropPixelsChange={handleFreeformPixels}
          />
        ) : (
          <Cropper
            image={imageSrc}
            crop={crop}
            zoom={zoom}
            rotation={preserveSource ? 0 : rotation}
            aspect={aspect}
            cropShape={cropShape}
            objectFit={cropShape === "round" ? "cover" : "contain"}
            showGrid={true}
            restrictPosition={true}
            initialCroppedAreaPercentages={initialCroppedAreaPercentages}
            style={
              cropShape === "round"
                ? { mediaStyle: { maxWidth: "none", maxHeight: "none" } }
                : {}
            }
            onCropChange={setCrop}
            onZoomChange={setZoom}
            onRotationChange={preserveSource ? undefined : setRotation}
            onCropComplete={onCropComplete}
          />
        )}
        {leadPlacement === "below-crop" ? (
          <p className="profile-photo-cropper__lead profile-photo-cropper__lead--below-crop">
            {lead}
          </p>
        ) : null}
      </div>

      <div className="profile-photo-cropper__controls">
        <div className="profile-photo-cropper__toolbar">
          {!hideToolbarExtras ? (
            <div className="profile-photo-cropper__tool-actions">
              <button
                type="button"
                className="profile-photo-cropper__tool-btn"
                disabled={saving || rotating}
                onClick={handleRotate90}
                title="Rotate 90 degrees clockwise"
              >
                <span aria-hidden>↺</span>
                <span>Rotate 90°</span>
              </button>
              <button
                type="button"
                className="profile-photo-cropper__tool-btn"
                disabled={saving || rotating}
                onClick={handleReset}
                title={
                  freeform
                    ? "Reset crop and rotation"
                    : "Reset position, rotation, and zoom"
                }
              >
                <span>Reset</span>
              </button>
            </div>
          ) : null}

          {freeform ? null : (
            <div className="profile-photo-cropper__zoom-wrap">
              <span className="profile-photo-cropper__zoom-label">Zoom</span>
              <button
                type="button"
                className="profile-photo-cropper__zoom-step-btn"
                disabled={saving || zoom <= 1}
                onClick={() => setZoom((z) => Math.max(1, +(z - 0.2).toFixed(2)))}
                aria-label="Zoom out"
              >
                −
              </button>
              <input
                type="range"
                min={1}
                max={3}
                step={0.05}
                value={zoom}
                disabled={saving}
                onChange={(e) => setZoom(Number.parseFloat(e.target.value))}
                className="profile-photo-cropper__zoom-input"
                aria-label="Zoom slider"
                aria-valuemin={1}
                aria-valuemax={3}
                aria-valuenow={zoom}
              />
              <button
                type="button"
                className="profile-photo-cropper__zoom-step-btn"
                disabled={saving || zoom >= 3}
                onClick={() => setZoom((z) => Math.min(3, +(z + 0.2).toFixed(2)))}
                aria-label="Zoom in"
              >
                +
              </button>
            </div>
          )}
        </div>

        {error ? (
          <p className="profile-photo-cropper__error" role="alert">
            {error}
          </p>
        ) : null}

        {actions ? (
          <div
            className={cn(
              "profile-photo-cropper__photo-actions",
              saving && "profile-photo-cropper__photo-actions--busy"
            )}
          >
            {actions}
          </div>
        ) : null}

        <footer
          className={cn(
            "profile-photo-cropper__footer",
            "profile-photo-cropper__footer--simple"
          )}
        >
          <button
            type="button"
            className="profile-photo-cropper__btn profile-photo-cropper__btn--cancel"
            disabled={saving}
            onClick={onCancel}
          >
            Cancel
          </button>
          <button
            type="button"
            className="profile-photo-cropper__btn profile-photo-cropper__btn--confirm"
            disabled={
              saving ||
              rotating ||
              (freeform ? !freeformPixels : !croppedAreaPixels)
            }
            onClick={() => void handleConfirm()}
          >
            {saving ? confirmingLabel : confirmLabel}
          </button>
        </footer>
      </div>

      {saving ? (
        <div className="profile-photo-cropper__saving">
          <SmoacSavingMark
            label={confirmingLabel.replace("…", "")}
            progress={uploadProgress}
          />
        </div>
      ) : null}
    </div>
  );

  if (typeof document === "undefined") {
    return null;
  }

  return createPortal(modal, document.body);
}
