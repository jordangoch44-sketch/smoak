"use client";

import {
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { createPortal } from "react-dom";
import { SmoacSavingMark } from "@/components/brand/SmoacSavingMark";
import { ProfilePhotoCropper } from "@/components/media/ProfilePhotoCropper";
import { ProfileMediaShimmer } from "@/components/profile/ProfileMediaShimmer";
import { PauseIcon, PlayIcon } from "@/components/ui/icons";
import { useBlockingModalOpen } from "@/hooks/useBlockingModalOpen";
import {
  captureVideoFrameDataUrl,
  clampVideoTrim,
  formatPlayerClock,
  primeVideoPreviewFrame,
  seekVideoToTime,
} from "@/lib/media/video-file";
import { SPECIALIST_VIDEO_MAX_SECONDS } from "@/lib/specialist-media-limits";
import { cn } from "@/lib/utils";
import "@/styles/media-shimmer.css";
import "@/styles/profile-photo-cropper.css";

const FILMSTRIP_FRAMES = 12;

export interface ProfileVideoEditorSave {
  posterDataUrl: string | null;
  time: number;
  trimStart: number;
  trimEnd: number;
  duration: number;
  sourceDuration: number;
}

interface ProfileVideoEditorProps {
  file?: File | null;
  src?: string;
  duration: number;
  initialTime?: number;
  initialTrimStart?: number;
  initialTrimEnd?: number;
  existingPosterUrl?: string;
  stepBadge?: string;
  onCancel: () => void;
  onSave: (
    result: ProfileVideoEditorSave,
    reportProgress?: (percent: number) => void
  ) => void | Promise<void>;
}

function timeFromClientX(
  clientX: number,
  strip: HTMLElement,
  duration: number
): number {
  const rect = strip.getBoundingClientRect();
  if (rect.width <= 0 || duration <= 0) return 0;
  const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
  return ratio * duration;
}

export function ProfileVideoEditor({
  file = null,
  src = "",
  duration,
  initialTime = 0,
  initialTrimStart = 0,
  initialTrimEnd,
  existingPosterUrl = "",
  stepBadge,
  onCancel,
  onSave,
}: ProfileVideoEditorProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const filmstripVideoRef = useRef<HTMLVideoElement>(null);
  const stripRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<"start" | "end" | "playhead" | null>(null);
  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  const [sourceDuration, setSourceDuration] = useState(Math.max(0, duration));
  const initialTrim = clampVideoTrim(
    Math.max(0, duration),
    initialTrimStart,
    initialTrimEnd ?? duration
  );
  const [trimStart, setTrimStart] = useState(initialTrim.start);
  const [trimEnd, setTrimEnd] = useState(initialTrim.end);
  const [time, setTime] = useState(
    Math.min(
      initialTrim.end,
      Math.max(initialTrim.start, initialTime || initialTrim.start)
    )
  );
  const [previewReady, setPreviewReady] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [filmstrip, setFilmstrip] = useState<string[]>([]);
  const [filmstripLoading, setFilmstripLoading] = useState(true);
  const [posterPreview, setPosterPreview] = useState(existingPosterUrl);
  const [pendingPoster, setPendingPoster] = useState<string | null>(null);
  const [cropSrc, setCropSrc] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const mediaSrc = objectUrl || src;
  const trim = clampVideoTrim(sourceDuration, trimStart, trimEnd);
  const remote = /^https?:\/\//i.test(mediaSrc);

  useBlockingModalOpen(true);

  useEffect(() => {
    if (!file) {
      setObjectUrl(null);
      return;
    }
    const url = URL.createObjectURL(file);
    setObjectUrl(url);
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [file]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !mediaSrc) {
      setFilmstripLoading(false);
      return;
    }
    let cancelled = false;
    setPreviewReady(false);
    setFilmstrip([]);
    setFilmstripLoading(true);
    void (async () => {
      try {
        const start = await primeVideoPreviewFrame(video);
        if (cancelled) return;
        const nextDuration =
          Number.isFinite(video.duration) && video.duration > 0
            ? video.duration
            : duration;
        setSourceDuration(nextDuration);
        const nextTrim = clampVideoTrim(
          nextDuration,
          initialTrimStart,
          initialTrimEnd ?? nextDuration
        );
        setTrimStart(nextTrim.start);
        setTrimEnd(nextTrim.end);
        const nextTime = Math.min(
          nextTrim.end,
          Math.max(nextTrim.start, initialTime || start)
        );
        setTime(nextTime);
        await seekVideoToTime(video, nextTime);
        if (cancelled) return;
        setPreviewReady(true);
        if (!existingPosterUrl) {
          try {
            const frame = await captureVideoFrameDataUrl(video, 240);
            if (!cancelled) setPosterPreview(frame);
          } catch {
            /* The tile can stay empty until Crop thumbnail captures a frame. */
          }
        }

        const filmstripVideo = filmstripVideoRef.current;
        if (!filmstripVideo) {
          setFilmstripLoading(false);
          return;
        }
        try {
          await primeVideoPreviewFrame(filmstripVideo);
          const frames: string[] = [];
          for (let index = 0; index < FILMSTRIP_FRAMES; index += 1) {
            const frameTime =
              nextDuration <= 0
                ? 0
                : (nextDuration * index) / Math.max(1, FILMSTRIP_FRAMES - 1);
            await seekVideoToTime(filmstripVideo, frameTime);
            if (cancelled) return;
            frames.push(await captureVideoFrameDataUrl(filmstripVideo, 160));
          }
          if (!cancelled && frames.length > 0) setFilmstrip(frames);
        } catch {
          /* CORS or decode failure still leaves trim and thumbnail crop usable. */
        } finally {
          if (!cancelled) setFilmstripLoading(false);
        }
      } catch (previewError) {
        if (cancelled) return;
        setFilmstripLoading(false);
        setError(
          previewError instanceof Error
            ? previewError.message
            : "Could not play this video. Try another clip."
        );
      }
    })();
    return () => {
      cancelled = true;
      video.pause();
    };
  }, [
    mediaSrc,
    duration,
    initialTime,
    initialTrimStart,
    initialTrimEnd,
    existingPosterUrl,
  ]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !playing) return;
    const onTime = () => {
      if (video.currentTime >= trim.end - 0.04) {
        video.pause();
        setPlaying(false);
        void seekVideoToTime(video, trim.start).then(() => {
          setTime(trim.start);
        });
        return;
      }
      setTime(video.currentTime);
    };
    video.addEventListener("timeupdate", onTime);
    return () => video.removeEventListener("timeupdate", onTime);
  }, [playing, trim.end, trim.start]);

  function seekPreview(nextTime: number) {
    const video = videoRef.current;
    const clamped = Math.min(trim.end, Math.max(trim.start, nextTime));
    setTime(clamped);
    if (video) void seekVideoToTime(video, clamped);
  }

  function applyTrim(nextStart: number, nextEnd: number) {
    const next = clampVideoTrim(sourceDuration, nextStart, nextEnd);
    setTrimStart(next.start);
    setTrimEnd(next.end);
    if (time < next.start || time > next.end) {
      seekPreview(Math.min(next.end, Math.max(next.start, time)));
    }
  }

  function onStripPointerDown(
    event: ReactPointerEvent<HTMLElement>,
    handle: "start" | "end" | "playhead"
  ) {
    if (saving || !previewReady) return;
    dragRef.current = handle;
    stripRef.current?.setPointerCapture(event.pointerId);
    const strip = stripRef.current;
    if (!strip) return;
    const nextTime = timeFromClientX(event.clientX, strip, sourceDuration);
    if (handle === "start") applyTrim(nextTime, trim.end);
    else if (handle === "end") applyTrim(trim.start, nextTime);
    else seekPreview(nextTime);
  }

  function onStripPointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    const handle = dragRef.current;
    const strip = stripRef.current;
    if (!handle || !strip) return;
    const nextTime = timeFromClientX(event.clientX, strip, sourceDuration);
    if (handle === "start") applyTrim(Math.min(nextTime, trim.end - 1), trim.end);
    else if (handle === "end")
      applyTrim(trim.start, Math.max(nextTime, trim.start + 1));
    else seekPreview(nextTime);
  }

  function onStripPointerUp() {
    dragRef.current = null;
  }

  async function togglePlay() {
    const video = videoRef.current;
    if (!video || !previewReady || saving) return;
    if (playing) {
      video.pause();
      setPlaying(false);
      return;
    }
    if (video.currentTime < trim.start || video.currentTime >= trim.end - 0.04) {
      await seekVideoToTime(video, trim.start);
      setTime(trim.start);
    }
    try {
      await video.play();
      setPlaying(true);
    } catch {
      setPlaying(false);
    }
  }

  async function openThumbnailCrop() {
    const video = videoRef.current;
    if (!video || !previewReady || saving) return;
    setError(null);
    try {
      video.pause();
      setPlaying(false);
      await seekVideoToTime(video, time);
      const frame = await captureVideoFrameDataUrl(video);
      setCropSrc(frame);
    } catch {
      setError("Could not crop that thumbnail. Try another frame.");
    }
  }

  async function handleConfirm() {
    if (saving || !previewReady || cropSrc) return;
    setSaving(true);
    setUploadProgress(null);
    setError(null);
    try {
      let posterDataUrl = pendingPoster;
      if (!posterDataUrl && !existingPosterUrl) {
        const video = videoRef.current;
        if (!video) throw new Error("Could not capture that frame.");
        await seekVideoToTime(video, time);
        posterDataUrl = await captureVideoFrameDataUrl(video);
      }
      await onSave(
        {
          posterDataUrl,
          time,
          trimStart: trim.start,
          trimEnd: trim.end,
          duration: trim.duration,
          sourceDuration,
        },
        (percent) => {
          if (!Number.isFinite(percent)) return;
          setUploadProgress(Math.max(0, Math.min(100, Math.round(percent))));
        }
      );
    } catch (saveError) {
      setError(
        saveError instanceof Error
          ? saveError.message
          : "Could not save this video."
      );
    } finally {
      setSaving(false);
      setUploadProgress(null);
    }
  }

  const startPct = sourceDuration > 0 ? (trim.start / sourceDuration) * 100 : 0;
  const endPct = sourceDuration > 0 ? (trim.end / sourceDuration) * 100 : 100;
  const timePct = sourceDuration > 0 ? (time / sourceDuration) * 100 : 0;

  const modal = (
    <div
      className="profile-photo-cropper profile-video-editor"
      role="dialog"
      aria-modal="true"
      aria-labelledby="profile-video-editor-title"
    >
      <header className="profile-photo-cropper__header profile-photo-cropper__header--compact">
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
        <h2
          id="profile-video-editor-title"
          className="profile-photo-cropper__title"
        >
          Edit video
        </h2>
      </header>

      <div className="profile-photo-cropper__stage">
        {mediaSrc ? (
          <>
            <video
              key={mediaSrc}
              ref={videoRef}
              src={mediaSrc}
              className="profile-photo-cropper__video"
              muted
              playsInline
              preload="auto"
              crossOrigin={remote ? "anonymous" : undefined}
              onError={() => {
                const video = videoRef.current;
                if (!video || video.getAttribute("src") !== mediaSrc) return;
                setPreviewReady(false);
                setFilmstripLoading(false);
                setError("Could not play this video. Try another clip.");
              }}
            />
            <video
              ref={filmstripVideoRef}
              src={mediaSrc}
              className="profile-video-editor__filmstrip-source"
              muted
              playsInline
              preload="auto"
              crossOrigin={remote ? "anonymous" : undefined}
              aria-hidden
            />
          </>
        ) : null}
        {!previewReady && !error ? (
          <p className="profile-video-frame-picker__loading">Loading preview…</p>
        ) : null}
        <p className="profile-photo-cropper__lead profile-photo-cropper__lead--below-crop profile-video-editor__hint">
          Drag the yellow handles to trim the clip. Crop the thumbnail from the
          frame on screen. Clips can be up to {SPECIALIST_VIDEO_MAX_SECONDS}{" "}
          seconds.
        </p>
        <button
          type="button"
          className={cn(
            "profile-video-editor__play",
            playing && "profile-video-editor__play--playing"
          )}
          onClick={() => void togglePlay()}
          disabled={!previewReady || saving}
          aria-label={playing ? "Pause preview" : "Play trimmed clip"}
        >
          {playing ? (
            <PauseIcon className="profile-video-editor__play-icon" />
          ) : (
            <PlayIcon className="profile-video-editor__play-icon" />
          )}
        </button>
      </div>

      <div className="profile-photo-cropper__controls">
        <div
          ref={stripRef}
          className="profile-video-editor__strip"
          onPointerDown={(event) => onStripPointerDown(event, "playhead")}
          onPointerMove={onStripPointerMove}
          onPointerUp={onStripPointerUp}
          onPointerCancel={onStripPointerUp}
        >
          <div className="profile-video-editor__frames" aria-hidden>
            {filmstrip.length > 0
              ? filmstrip.map((frame, index) => (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img key={`${frame.slice(0, 24)}-${index}`} src={frame} alt="" />
                ))
              : Array.from({ length: FILMSTRIP_FRAMES }, (_, index) => (
                  <span key={index} className="profile-video-editor__frame-slot" />
                ))}
          </div>
          {filmstripLoading ? (
            <ProfileMediaShimmer />
          ) : null}
          <span
            className="profile-video-editor__shade profile-video-editor__shade--start"
            style={{ width: `${startPct}%` }}
          />
          <span
            className="profile-video-editor__shade profile-video-editor__shade--end"
            style={{ width: `${Math.max(0, 100 - endPct)}%` }}
          />
          <span
            className="profile-video-editor__window"
            style={{ left: `${startPct}%`, width: `${Math.max(0, endPct - startPct)}%` }}
          />
          <button
            type="button"
            className="profile-video-editor__handle profile-video-editor__handle--start"
            style={{ left: `${startPct}%` }}
            aria-label="Trim start"
            onPointerDown={(event) => {
              event.stopPropagation();
              onStripPointerDown(event, "start");
            }}
          />
          <button
            type="button"
            className="profile-video-editor__handle profile-video-editor__handle--end"
            style={{ left: `${endPct}%` }}
            aria-label="Trim end"
            onPointerDown={(event) => {
              event.stopPropagation();
              onStripPointerDown(event, "end");
            }}
          />
          <span
            className="profile-video-editor__playhead"
            style={{ left: `${timePct}%` }}
          />
        </div>

        <div className="profile-video-editor__meta">
          <span>{formatPlayerClock(trim.start)}</span>
          <span>{formatPlayerClock(trim.end)}</span>
        </div>

        <div className="profile-video-editor__thumb-row">
          <button
            type="button"
            className="smoac-control profile-photo-cropper__photo-action"
            disabled={!previewReady || saving}
            onClick={() => void openThumbnailCrop()}
          >
            Crop thumbnail
          </button>
          <div className="profile-video-editor__thumb">
            {posterPreview ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={posterPreview}
                alt=""
                onError={() => {
                  const video = videoRef.current;
                  if (!video || !previewReady) {
                    setPosterPreview("");
                    return;
                  }
                  void captureVideoFrameDataUrl(video, 240)
                    .then((frame) => setPosterPreview(frame))
                    .catch(() => setPosterPreview(""));
                }}
              />
            ) : previewReady ? null : (
              <ProfileMediaShimmer />
            )}
          </div>
        </div>

        {error ? (
          <p className="profile-photo-cropper__error" role="alert">
            {error}
          </p>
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
            disabled={saving || !previewReady}
            onClick={() => void handleConfirm()}
          >
            {saving ? "Saving…" : "Save"}
          </button>
        </footer>
      </div>

      {saving ? (
        <div className="profile-photo-cropper__saving">
          <SmoacSavingMark label="Saving" progress={uploadProgress} />
        </div>
      ) : null}

      {cropSrc ? (
        <ProfilePhotoCropper
          imageSrc={cropSrc}
          aspect={1}
          cropShape="rect"
          title="Crop thumbnail"
          lead="This square is the still people see before the clip plays."
          leadPlacement="below-crop"
          confirmLabel="Use thumbnail"
          confirmingLabel="Saving…"
          hideToolbarExtras
          onCancel={() => setCropSrc(null)}
          onSave={(imageData) => {
            setPendingPoster(imageData);
            setPosterPreview(imageData);
            setCropSrc(null);
          }}
        />
      ) : null}
    </div>
  );

  if (typeof document === "undefined") return null;
  return createPortal(modal, document.body);
}
