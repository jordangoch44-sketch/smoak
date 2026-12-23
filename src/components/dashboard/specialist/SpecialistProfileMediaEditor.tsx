"use client";

import { useEffect, useId, useRef, useState, type ChangeEvent } from "react";
import { ProfilePhotoCropper } from "@/components/media/ProfilePhotoCropper";
import {
  ProfileVideoEditor,
  type ProfileVideoEditorSave,
} from "@/components/media/ProfileVideoEditor";
import { usePhotoGridDrag } from "@/hooks/usePhotoGridDrag";
import { prepareImageDataUrlForUpload } from "@/lib/media/crop-image";
import {
  dataUrlByteLength,
  weightedUploadPercent,
} from "@/lib/media/upload-progress";
import {
  rejectUnsupportedPhonePhoto,
  uploadSpecialistDashboardMedia,
  uploadSpecialistDashboardVideo,
} from "@/lib/media/specialist-media-upload";
import {
  measureSlideshowCoverAspect,
  normalizeSlideshowImageKey,
  parseSlideshowFrameMap,
  pruneSlideshowFrameMap,
  resolveSlideshowFrame,
  serializeSlideshowFrameMap,
  slideshowFrameViewArea,
  type SlideshowFrameMap,
} from "@/lib/media/slideshow-frame";
import {
  parseMediaUrlList,
  promoteMediaUrl,
  serializeMediaUrlList,
  SPECIALIST_MEDIA_LIMITS,
  specialistMediaLimitsForPlan,
} from "@/lib/specialist-media-limits";
import {
  parseVideoPosterMap,
  pruneVideoPosterMap,
  resolveVideoPoster,
  serializeVideoPosterMap,
  type VideoPosterMap,
} from "@/lib/media/video-poster";
import {
  clampVideoTrim,
  formatClipSecondsLabel,
  inspectPhoneVideoFile,
} from "@/lib/media/video-file";
import { SPECIALIST_STORAGE_ACCEPT } from "@/lib/supabase/constants";
import { CloseIcon, LockIcon, PlayIcon } from "@/components/ui/icons";
import { cn } from "@/lib/utils";
import type { ProfilePhotoCropSettings } from "@/types/specialist-application";

interface SpecialistProfileMediaEditorProps {
  coverImageUrl: string;
  photoNotes: string;
  slideshowFramesJson: string;
  headerMediaOrder?: string;
  videoNotes: string;
  videoPostersJson?: string;
  isPremium: boolean;
  isProPlus?: boolean;
  specialistId?: string | null;
  onUpgrade?: () => void;
  onChange: (patch: {
    coverImageUrl?: string;
    photoNotes?: string;
    slideshowFramesJson?: string;
    headerMediaOrder?: string;
    videoNotes?: string;
    videoPostersJson?: string;
  }) => void;
}

interface CropQueueItem {
  dataUrl: string;
  replaceIndex?: number;
  /** Existing slideshow photo this crop replaces. */
  sourceUrl?: string;
  initialFrame?: ProfilePhotoCropSettings;
}

interface CropQueueState {
  items: CropQueueItem[];
  currentIndex: number;
  uploadedUrls: string[];
  uploadedFrames: SlideshowFrameMap;
}

interface FrameQueueItem {
  file: File;
  duration: number;
}

function armPinVideo(node: HTMLVideoElement) {
  node.defaultMuted = true;
  node.muted = true;
  node.playsInline = true;
  node.setAttribute("playsinline", "");
  node.setAttribute("webkit-playsinline", "");
}

function pinVideoPoster(posterUrl: string | undefined, videoUrl: string) {
  const poster = posterUrl?.trim() ?? "";
  if (!poster || poster === videoUrl) return undefined;
  if (/\.(mov|mp4|m4v|webm)(\?|#|$)/i.test(poster)) return undefined;
  return poster;
}

/** Muted looping preview for a slideshow video tile. Restarts after refresh. */
function SlideshowPinVideo({
  src,
  poster,
  paused,
}: {
  src: string;
  poster?: string;
  paused: boolean;
}) {
  const ref = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    let cancelled = false;

    const start = () => {
      if (cancelled) return;
      armPinVideo(video);
      if (paused || document.hidden) {
        video.pause();
        return;
      }
      const play = video.play();
      if (play) void play.catch(() => {});
    };

    start();
    video.addEventListener("loadeddata", start);
    video.addEventListener("canplay", start);
    document.addEventListener("visibilitychange", start);
    window.addEventListener("pageshow", start);
    const retry = window.setInterval(() => {
      if (cancelled || paused || document.hidden) return;
      if (!video.paused && !video.ended) {
        window.clearInterval(retry);
        return;
      }
      start();
    }, 400);
    const stopRetry = window.setTimeout(() => window.clearInterval(retry), 5000);

    return () => {
      cancelled = true;
      window.clearInterval(retry);
      window.clearTimeout(stopRetry);
      video.removeEventListener("loadeddata", start);
      video.removeEventListener("canplay", start);
      document.removeEventListener("visibilitychange", start);
      window.removeEventListener("pageshow", start);
      video.pause();
    };
  }, [paused, src]);

  return (
    <video
      ref={(node) => {
        ref.current = node;
        if (node) armPinVideo(node);
      }}
      className="specialist-media-editor__pin-video"
      src={src.includes("#") ? src : `${src}#t=0.001`}
      poster={pinVideoPoster(poster, src)}
      muted
      playsInline
      autoPlay={!paused}
      loop
      preload="auto"
      disablePictureInPicture
      aria-hidden
    />
  );
}

function isVideoFile(file: File): boolean {
  if (file.type.startsWith("video/")) return true;
  return /\.(mp4|mov|m4v|webm)$/i.test(file.name);
}

function buildSlideshowOrder(
  stored: string,
  photos: readonly string[],
  videos: readonly string[]
): string[] {
  const allowed = new Set([...photos, ...videos]);
  const order = parseMediaUrlList(stored).filter((url) => allowed.has(url));
  const seen = new Set(order);
  for (const url of photos) {
    if (!seen.has(url)) {
      order.push(url);
      seen.add(url);
    }
  }
  for (const url of videos) {
    if (!seen.has(url)) {
      order.push(url);
      seen.add(url);
    }
  }
  return order;
}

/** Header slideshow — photos and videos in one order, with in-browser crop. */
export function SpecialistProfileMediaEditor({
  coverImageUrl,
  photoNotes,
  slideshowFramesJson,
  headerMediaOrder = "",
  videoNotes,
  videoPostersJson = "",
  isPremium,
  isProPlus = false,
  specialistId,
  onUpgrade,
  onChange,
}: SpecialistProfileMediaEditorProps) {
  const limits = specialistMediaLimitsForPlan(isPremium, isProPlus);
  const headerImages = parseMediaUrlList(photoNotes);
  const headerVideos = parseMediaUrlList(videoNotes);
  const slideshowUrls = buildSlideshowOrder(
    headerMediaOrder,
    headerImages,
    headerVideos
  );
  const slideshowFrames = parseSlideshowFrameMap(slideshowFramesJson);
  const videoPosters = parseVideoPosterMap(videoPostersJson);
  const cover = coverImageUrl.trim() || headerImages[0] || "";
  const mediaInputId = useId();
  const pendingVideosRef = useRef<File[]>([]);
  const videoCap = SPECIALIST_MEDIA_LIMITS.proPlus.videos;
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [brokenHeaderUrls, setBrokenHeaderUrls] = useState<string[]>([]);
  const [cropQueue, setCropQueue] = useState<CropQueueState | null>(null);
  const [frameQueue, setFrameQueue] = useState<FrameQueueItem[]>([]);
  const [frameIndex, setFrameIndex] = useState(0);
  const [selectedUrl, setSelectedUrl] = useState<string | null>(null);
  const [editingVideoUrl, setEditingVideoUrl] = useState<string | null>(null);

  const atImageLimit = headerImages.length >= limits.images;
  const atVideoLimit = headerVideos.length >= videoCap;
  const currentFrame = frameQueue[frameIndex] ?? null;

  function markHeaderBroken(url: string) {
    setBrokenHeaderUrls((prev) =>
      prev.includes(url) ? prev : [...prev, url]
    );
  }

  function setHeaderImages(
    next: string[],
    nextFrames?: SlideshowFrameMap,
    coverOverride?: string,
    nextOrder?: string[]
  ) {
    const trimmed = next.map((url) => url.trim()).filter(Boolean);
    const nextCover =
      coverOverride && trimmed.includes(coverOverride)
        ? coverOverride
        : cover && trimmed.includes(cover)
          ? cover
          : trimmed[0] || "";
    const frameBase = nextFrames ?? slideshowFrames;
    const order =
      nextOrder ??
      buildSlideshowOrder(headerMediaOrder, trimmed, headerVideos);
    setBrokenHeaderUrls((prev) => prev.filter((url) => trimmed.includes(url)));
    onChange({
      photoNotes: serializeMediaUrlList(trimmed),
      coverImageUrl: nextCover,
      headerMediaOrder: serializeMediaUrlList(order),
      slideshowFramesJson: serializeSlideshowFrameMap(
        pruneSlideshowFrameMap(frameBase, trimmed)
      ),
    });
  }

  function makeCover(url: string) {
    const promoted = promoteMediaUrl(headerImages, url);
    onChange({
      photoNotes: serializeMediaUrlList(promoted),
      coverImageUrl: url.trim(),
      headerMediaOrder: serializeMediaUrlList(
        promoteMediaUrl(slideshowUrls, url)
      ),
    });
  }

  async function queueHeaderImages(selected: File[]): Promise<boolean> {
    if (selected.length === 0 || currentFrame) return false;

    if (atImageLimit) {
      setError(
        isPremium
          ? `Pro allows up to ${limits.images} header images.`
          : `Free includes ${limits.images} header images.`
      );
      return false;
    }

    const remainingSlots = limits.images - headerImages.length;
    const selectedFiles = selected.slice(0, remainingSlots);

    if (selected.length > remainingSlots) {
      setError(
        `Selected ${selected.length} photos; only ${remainingSlots} more allowed on your plan.`
      );
    } else {
      setError(null);
    }

    setBusy(true);
    try {
      const validItems: CropQueueItem[] = [];
      for (const file of selectedFiles) {
        const phoneReject = rejectUnsupportedPhonePhoto(file);
        if (phoneReject) {
          setError(phoneReject);
          continue;
        }
        try {
          validItems.push({
            dataUrl: await prepareImageDataUrlForUpload(file, "gallery"),
          });
        } catch {
          setError("Could not read one of the selected photos.");
        }
      }

      if (validItems.length === 0) return false;

      setCropQueue({
        items: validItems,
        currentIndex: 0,
        uploadedUrls: [],
        uploadedFrames: {},
      });
      return true;
    } finally {
      setBusy(false);
    }
  }

  function handleAddHeaderImages(event: ChangeEvent<HTMLInputElement>) {
    const selected = Array.from(event.target.files ?? []);
    event.target.value = "";
    void queueHeaderImages(selected);
  }

  function handleAdjustExistingPhoto(index: number) {
    const url = headerImages[index];
    if (!url) return;
    setCropQueue({
      items: [
        {
          dataUrl: url,
          replaceIndex: index,
          sourceUrl: url,
          initialFrame: resolveSlideshowFrame(slideshowFrames, url),
        },
      ],
      currentIndex: 0,
      uploadedUrls: [],
      uploadedFrames: {},
    });
  }

  async function handleFrameSave(
    imageData: string,
    frame: ProfilePhotoCropSettings,
    reportProgress?: (percent: number) => void
  ) {
    if (!cropQueue) return;
    const currentItem = cropQueue.items[cropQueue.currentIndex];
    if (!currentItem) return;

    setBusy(true);
    try {
      const savedFrame: ProfilePhotoCropSettings = {
        x: frame.x,
        y: frame.y,
        zoom: Math.min(3, Math.max(1, frame.zoom || 1)),
        ...(typeof frame.areaX === "number" &&
        typeof frame.areaY === "number" &&
        typeof frame.areaWidth === "number" &&
        typeof frame.areaHeight === "number"
          ? {
              areaX: frame.areaX,
              areaY: frame.areaY,
              areaWidth: frame.areaWidth,
              areaHeight: frame.areaHeight,
            }
          : {}),
      };
      const nextFrames: SlideshowFrameMap = { ...slideshowFrames };

      const previousUrl =
        currentItem.sourceUrl ??
        (currentItem.replaceIndex !== undefined
          ? headerImages[currentItem.replaceIndex]
          : undefined);
      const keepStoredPhoto =
        Boolean(previousUrl) &&
        /^https?:\/\//i.test(previousUrl ?? "") &&
        !imageData.startsWith("data:");

      if (keepStoredPhoto && previousUrl) {
        nextFrames[normalizeSlideshowImageKey(previousUrl)] = savedFrame;
        setHeaderImages(headerImages, nextFrames);
        reportProgress?.(100);
        setCropQueue(null);
        return;
      }

      const uploadedUrl = await uploadSpecialistDashboardMedia(
        specialistId,
        imageData,
        "gallery",
        reportProgress
      );

      const frameKey = normalizeSlideshowImageKey(uploadedUrl);
      if (previousUrl) {
        delete nextFrames[normalizeSlideshowImageKey(previousUrl)];
        const index = headerImages.indexOf(previousUrl);
        if (index < 0) {
          setCropQueue(null);
          return;
        }
        const next = [...headerImages];
        next[index] = uploadedUrl;
        nextFrames[frameKey] = savedFrame;
        setHeaderImages(
          next,
          nextFrames,
          cover === previousUrl ? uploadedUrl : undefined,
          slideshowUrls.map((item) =>
            item === previousUrl ? uploadedUrl : item
          )
        );
        setSelectedUrl(uploadedUrl);
        setCropQueue(null);
        return;
      }

      const queuedFrames = {
        ...cropQueue.uploadedFrames,
        [frameKey]: savedFrame,
      };
      const nextUploaded = [...cropQueue.uploadedUrls, uploadedUrl];
      if (cropQueue.currentIndex < cropQueue.items.length - 1) {
        setCropQueue({
          ...cropQueue,
          currentIndex: cropQueue.currentIndex + 1,
          uploadedUrls: nextUploaded,
          uploadedFrames: queuedFrames,
        });
      } else {
        setHeaderImages([...headerImages, ...nextUploaded], {
          ...nextFrames,
          ...queuedFrames,
        });
        setCropQueue(null);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed.");
      throw err;
    } finally {
      setBusy(false);
    }
  }

  const currentCropItem =
    cropQueue && cropQueue.items[cropQueue.currentIndex]
      ? cropQueue.items[cropQueue.currentIndex]
      : null;
  const [coverAspect, setCoverAspect] = useState(() =>
    measureSlideshowCoverAspect()
  );

  useEffect(() => {
    if (!currentCropItem) return;
    setCoverAspect(measureSlideshowCoverAspect());
  }, [currentCropItem]);

  useEffect(() => {
    if (cropQueue) return;
    const pending = pendingVideosRef.current;
    if (pending.length === 0) return;
    pendingVideosRef.current = [];
    void queueHeaderVideos(pending);
  }, [cropQueue]);

  function reorderSlideshow(next: string[]) {
    const photoSet = new Set(headerImages);
    const videoSet = new Set(headerVideos);
    const photos = next.filter((url) => photoSet.has(url));
    const videos = next.filter((url) => videoSet.has(url));
    onChange({
      photoNotes: serializeMediaUrlList(photos),
      videoNotes: serializeMediaUrlList(videos),
      headerMediaOrder: serializeMediaUrlList(next),
    });
  }

  const headerDrag = usePhotoGridDrag(
    slideshowUrls,
    slideshowUrls.length > 1,
    reorderSlideshow,
    (url) =>
      headerVideos.includes(url)
        ? resolveVideoPoster(videoPosters, url)?.posterUrl || url
        : url
  );

  function openPhoto(url: string) {
    const index = headerImages.indexOf(url);
    if (index < 0) return;
    setSelectedUrl(url);
    handleAdjustExistingPhoto(index);
  }

  function removeHeaderPhoto(url: string) {
    setSelectedUrl((current) => (current === url ? null : current));
    setHeaderImages(headerImages.filter((item) => item !== url));
  }

  function commitVideos(nextUrls: string[], nextPosters: VideoPosterMap) {
    const pruned = pruneVideoPosterMap(nextPosters, nextUrls);
    const nextSet = new Set(nextUrls);
    const kept = slideshowUrls.filter(
      (url) => headerImages.includes(url) || nextSet.has(url)
    );
    const added = nextUrls.filter((url) => !kept.includes(url));
    onChange({
      videoNotes: serializeMediaUrlList(nextUrls),
      videoPostersJson: serializeVideoPosterMap(pruned),
      headerMediaOrder: serializeMediaUrlList([...kept, ...added]),
    });
  }

  function removeHeaderVideo(url: string) {
    setSelectedUrl((current) => (current === url ? null : current));
    commitVideos(
      headerVideos.filter((item) => item !== url),
      parseVideoPosterMap(videoPostersJson)
    );
  }

  async function queueHeaderVideos(selected: File[]) {
    if (selected.length === 0 || !isProPlus || currentFrame || cropQueue) return;
    if (atVideoLimit) {
      setError(`PRO+ allows up to ${videoCap} videos.`);
      return;
    }

    const remaining = videoCap - headerVideos.length;
    const files = selected.slice(0, remaining);
    setBusy(true);
    setError(null);
    setProgress("Reading…");
    try {
      const valid: FrameQueueItem[] = [];
      for (const file of files) {
        try {
          const { duration } = await inspectPhoneVideoFile(file);
          valid.push({ file, duration });
        } catch (err) {
          setError(
            err instanceof Error ? err.message : "Could not add video."
          );
        }
      }
      if (valid.length === 0) return;
      if (selected.length > remaining) {
        setError(
          `Selected ${selected.length} videos; only ${remaining} more allowed.`
        );
      }
      setFrameQueue(valid);
      setFrameIndex(0);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not add video.");
    } finally {
      setBusy(false);
      setProgress(null);
    }
  }

  async function handleAddSlideshowMedia(event: ChangeEvent<HTMLInputElement>) {
    const selected = Array.from(event.target.files ?? []);
    event.target.value = "";
    if (selected.length === 0 || currentFrame || cropQueue) return;

    const images = selected.filter((file) => !isVideoFile(file));
    const videos = selected.filter((file) => isVideoFile(file));

    if (videos.length > 0 && !isProPlus) {
      onUpgrade?.();
    }

    const videosToAdd = isProPlus ? videos : [];
    if (images.length === 0 && videosToAdd.length === 0) return;

    if (images.length > 0 && videosToAdd.length > 0) {
      const started = await queueHeaderImages(images);
      if (started) pendingVideosRef.current = videosToAdd;
      else await queueHeaderVideos(videosToAdd);
      return;
    }

    if (images.length > 0) {
      await queueHeaderImages(images);
      return;
    }

    await queueHeaderVideos(videosToAdd);
  }

  async function handleVideoEditorSave(
    result: ProfileVideoEditorSave,
    reportProgress?: (percent: number) => void
  ) {
    const trim = clampVideoTrim(
      result.sourceDuration || currentFrame?.duration || result.trimEnd,
      result.trimStart,
      result.trimEnd
    );

    if (editingVideoUrl) {
      setBusy(true);
      setProgress("Saving…");
      try {
        const current = resolveVideoPoster(videoPosters, editingVideoUrl);
        let posterUrl = current?.posterUrl ?? "";
        if (result.posterDataUrl) {
          posterUrl = await uploadSpecialistDashboardMedia(
            specialistId,
            result.posterDataUrl,
            "gallery",
            reportProgress
          );
        }
        if (!posterUrl) {
          throw new Error("Could not save that thumbnail.");
        }
        commitVideos(headerVideos, {
          ...videoPosters,
          [editingVideoUrl]: {
            posterUrl,
            duration: trim.duration,
            time: result.time,
            trimStart: trim.start,
            trimEnd: trim.end,
          },
        });
        setEditingVideoUrl(null);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not save video.");
        throw err;
      } finally {
        setBusy(false);
        setProgress(null);
      }
      return;
    }

    const item = currentFrame;
    if (!item) return;
    if (!result.posterDataUrl) {
      throw new Error("Could not capture that frame.");
    }
    setBusy(true);
    setProgress("Uploading…");
    const posterWeight = Math.max(1, dataUrlByteLength(result.posterDataUrl));
    const videoWeight = Math.max(1, item.file.size);
    let posterPercent = 0;
    let videoPercent = 0;
    const reportUpload = () => {
      const next = weightedUploadPercent([
        { weight: posterWeight, percent: posterPercent },
        { weight: videoWeight, percent: videoPercent },
      ]);
      if (next != null) reportProgress?.(next);
    };
    try {
      const posterUrl = await uploadSpecialistDashboardMedia(
        specialistId,
        result.posterDataUrl,
        "gallery",
        (percent) => {
          posterPercent = percent;
          reportUpload();
        }
      );
      posterPercent = 100;
      reportUpload();
      const videoUrl = await uploadSpecialistDashboardVideo(
        specialistId,
        item.file,
        (percent) => {
          videoPercent = percent;
          reportUpload();
        }
      );
      const nextPosters: VideoPosterMap = {
        ...videoPosters,
        [videoUrl]: {
          posterUrl,
          duration: trim.duration,
          time: result.time,
          trimStart: trim.start,
          trimEnd: trim.end,
        },
      };
      commitVideos([...headerVideos, videoUrl], nextPosters);
      if (frameIndex < frameQueue.length - 1) {
        setFrameIndex(frameIndex + 1);
      } else {
        setFrameQueue([]);
        setFrameIndex(0);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not upload video.");
      throw err;
    } finally {
      setBusy(false);
      setProgress(null);
    }
  }

  const editingUrl = currentCropItem?.sourceUrl ?? "";
  const editingIsCover = Boolean(editingUrl) && editingUrl === cover;
  const editingView = slideshowFrameViewArea(currentCropItem?.initialFrame);
  const highlightedUrl =
    editingUrl ||
    (selectedUrl && slideshowUrls.includes(selectedUrl) ? selectedUrl : "");

  return (
    <div className="specialist-media-editor">
      <div className="specialist-media-editor__pins">
        <p className="specialist-media-editor__hint">
          Drag to Edit slideshow order
        </p>
        <p className="specialist-media-editor__usage">
          Pics - {headerImages.length}/{limits.images} Vids {headerVideos.length}/{videoCap}
        </p>
        <div
          ref={headerDrag.rowRef}
          className="specialist-media-editor__pin-row"
          aria-label="Slideshow pictures and videos"
        >
          {slideshowUrls.map((url, index) => {
            const isVideo = headerVideos.includes(url);
            const isBroken = !isVideo && brokenHeaderUrls.includes(url);
            const photoIndex = headerImages.indexOf(url);
            const notLive =
              !isVideo && !isPremium && photoIndex >= limits.images;
            const poster = isVideo
              ? resolveVideoPoster(videoPosters, url)?.posterUrl
              : url;
            const isSelected = highlightedUrl === url;
            return (
              <div
                key={`${isVideo ? "video" : "photo"}:${url}`}
                className={cn(
                  "specialist-transforms-editor__tile",
                  slideshowUrls.length > 1 &&
                    "specialist-transforms-editor__tile--sortable",
                  headerDrag.draggingUrl === url &&
                    "specialist-transforms-editor__tile--dragging"
                )}
                data-result-index={index}
              >
                {isBroken ? (
                  <label className="smoac-control specialist-media-editor__pin-tile specialist-media-editor__pin-tile--add">
                    <span aria-hidden>+</span>
                    <span>Replace</span>
                    <input
                      type="file"
                      accept={`${SPECIALIST_STORAGE_ACCEPT.galleryImage},.jpg,.jpeg,.png,.webp`}
                      className="specialist-media-editor__pin-file"
                      onChange={(event) => void handleAddHeaderImages(event)}
                      disabled={busy || Boolean(currentFrame)}
                    />
                  </label>
                ) : (
                  <button
                    type="button"
                    className={cn(
                      "smoac-control specialist-media-editor__pin-tile",
                      isVideo && "specialist-media-editor__pin-tile--video",
                      isSelected && "specialist-media-editor__pin-tile--selected"
                    )}
                    onPointerDown={(event) => headerDrag.onPointerDown(event, url)}
                    onPointerMove={headerDrag.onPointerMove}
                    onPointerUp={headerDrag.endDrag}
                    onPointerCancel={headerDrag.endDrag}
                    onContextMenu={(event) => event.preventDefault()}
                    onDragStart={(event) => event.preventDefault()}
                    onClick={() => {
                      if (headerDrag.consumeSuppressedClick()) return;
                      setSelectedUrl(url);
                      if (isVideo) {
                        setEditingVideoUrl(url);
                        return;
                      }
                      openPhoto(url);
                    }}
                    aria-pressed={isSelected}
                    aria-label={
                      isVideo
                        ? `Edit slideshow video ${index + 1}. Drag to reorder.`
                        : `Edit slideshow photo ${index + 1}. Drag to reorder.`
                    }
                  >
                    {isVideo ? (
                      <SlideshowPinVideo
                        src={url}
                        poster={poster}
                        paused={Boolean(editingVideoUrl) || Boolean(currentFrame)}
                      />
                    ) : (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={poster}
                        alt=""
                        draggable={false}
                        onError={() => markHeaderBroken(url)}
                      />
                    )}
                    {isVideo ? (
                      <span className="specialist-media-editor__pin-play" aria-hidden>
                        <span className="specialist-media-editor__pin-play-badge">
                          <PlayIcon className="specialist-media-editor__pin-play-icon" />
                        </span>
                      </span>
                    ) : null}
                    {isVideo &&
                    (resolveVideoPoster(videoPosters, url)?.duration ?? 0) > 0 ? (
                      <span className="specialist-media-editor__clip-seconds">
                        {formatClipSecondsLabel(
                          resolveVideoPoster(videoPosters, url)?.duration ?? 0
                        )}
                      </span>
                    ) : null}
                    {notLive ? (
                      <span className="specialist-media-editor__pin-not-live">
                        Not live
                      </span>
                    ) : null}
                    <span className="specialist-media-editor__pin-index">
                      {index + 1}
                    </span>
                  </button>
                )}
                <button
                  type="button"
                  className="smoac-control specialist-transforms-editor__remove"
                  aria-label={
                    isVideo
                      ? `Remove slideshow video ${index + 1}`
                      : `Remove slideshow photo ${index + 1}`
                  }
                  onClick={() =>
                    isVideo ? removeHeaderVideo(url) : removeHeaderPhoto(url)
                  }
                >
                  <CloseIcon className="specialist-transforms-editor__remove-icon" />
                </button>
              </div>
            );
          })}

          {!atImageLimit || !atVideoLimit ? (
            <label
              className={cn(
                "smoac-control specialist-media-editor__pin-tile specialist-media-editor__pin-tile--add",
                busy && "specialist-media-editor__pin-tile--busy"
              )}
            >
              <span aria-hidden>+</span>
              <span>
                {progress
                  ? progress
                  : busy
                    ? "Preparing…"
                    : "Pic/Vid"}
              </span>
              <input
                id={mediaInputId}
                type="file"
                multiple
                accept={[
                  !atImageLimit
                    ? `${SPECIALIST_STORAGE_ACCEPT.galleryImage},.jpg,.jpeg,.png,.webp,image/*`
                    : "",
                  !atVideoLimit
                    ? `${SPECIALIST_STORAGE_ACCEPT.galleryVideo},video/*`
                    : "",
                ]
                  .filter(Boolean)
                  .join(",")}
                className="specialist-media-editor__pin-file"
                onChange={(event) => void handleAddSlideshowMedia(event)}
                disabled={busy || Boolean(currentFrame) || Boolean(cropQueue)}
              />
            </label>
          ) : !isPremium || !isProPlus ? (
            <button
              type="button"
              className="smoac-control specialist-media-editor__pin-tile specialist-media-editor__pin-tile--add specialist-media-editor__pin-tile--locked"
              onClick={() => onUpgrade?.()}
              aria-label="Unlock more slideshow photos and videos"
            >
              <LockIcon className="specialist-media-editor__add-lock" />
              <span>Pic/Vid</span>
            </button>
          ) : null}
        </div>
      </div>

      {headerDrag.ghost}

      {error ? (
        <p className="dashboard-upload-error" role="alert">
          {error}
        </p>
      ) : null}

      {currentCropItem ? (
        <ProfilePhotoCropper
          key={editingUrl || `new-${cropQueue?.currentIndex ?? 0}`}
          imageSrc={currentCropItem.dataUrl}
          aspect={coverAspect}
          className="profile-photo-cropper--slideshow"
          cropShape="rect"
          preserveSource
          hideToolbarExtras
          initialCroppedAreaPercentages={editingView ?? undefined}
          initialCrop={
            editingView
              ? { x: 0, y: 0 }
              : {
                  x: currentCropItem.initialFrame?.x ?? 0,
                  y: currentCropItem.initialFrame?.y ?? 0,
                }
          }
          initialZoom={editingView ? 1 : (currentCropItem.initialFrame?.zoom ?? 1)}
          title="Crop photo"
          lead="This frame is what the slideshow shows. Drag and zoom. The photo stays whole, so you can move it again."
          leadPlacement="below-crop"
          stepBadge={
            cropQueue && cropQueue.items.length > 1
              ? `Photo ${cropQueue.currentIndex + 1} of ${cropQueue.items.length}`
              : undefined
          }
          confirmLabel={
            cropQueue && cropQueue.currentIndex < cropQueue.items.length - 1
              ? "Save & Next →"
              : "Save"
          }
          confirmingLabel="Saving…"
          actions={
            editingUrl ? (
              <button
                type="button"
                className={cn(
                  "smoac-control profile-photo-cropper__photo-action",
                  editingIsCover && "profile-photo-cropper__photo-action--on"
                )}
                onClick={() => makeCover(editingUrl)}
                disabled={editingIsCover}
                aria-pressed={editingIsCover}
              >
                {editingIsCover ? "Cover photo" : "Set as cover photo"}
              </button>
            ) : null
          }
          onCancel={() => {
            setCropQueue(null);
          }}
          onSave={async (imageData, frame, _area, _rotation, reportProgress) => {
            await handleFrameSave(imageData, frame, reportProgress);
          }}
        />
      ) : null}

      {currentFrame ? (
        <ProfileVideoEditor
          file={currentFrame.file}
          duration={currentFrame.duration}
          stepBadge={
            frameQueue.length > 1
              ? `Video ${frameIndex + 1} of ${frameQueue.length}`
              : undefined
          }
          onCancel={() => {
            setFrameQueue([]);
            setFrameIndex(0);
          }}
          onSave={handleVideoEditorSave}
        />
      ) : null}

      {editingVideoUrl ? (
        <ProfileVideoEditor
          src={editingVideoUrl}
          duration={Math.max(
            resolveVideoPoster(videoPosters, editingVideoUrl)?.duration ?? 0,
            resolveVideoPoster(videoPosters, editingVideoUrl)?.trimEnd ?? 0
          )}
          initialTime={resolveVideoPoster(videoPosters, editingVideoUrl)?.time}
          initialTrimStart={
            resolveVideoPoster(videoPosters, editingVideoUrl)?.trimStart ?? 0
          }
          initialTrimEnd={
            resolveVideoPoster(videoPosters, editingVideoUrl)?.trimEnd
          }
          existingPosterUrl={
            resolveVideoPoster(videoPosters, editingVideoUrl)?.posterUrl
          }
          onCancel={() => setEditingVideoUrl(null)}
          onSave={handleVideoEditorSave}
        />
      ) : null}
    </div>
  );
}
