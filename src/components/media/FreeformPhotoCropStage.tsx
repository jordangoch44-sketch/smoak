"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
import type { Area } from "react-easy-crop";
import {
  clampCropToBounds,
  containImageRect,
  cropRectToPixels,
  FREEFORM_CROP_MIN_PX,
  resizeFreeformCrop,
  type CropRect,
  type FreeformCropHandle,
} from "@/lib/media/freeform-crop";

const HANDLES: Exclude<FreeformCropHandle, "move">[] = [
  "nw",
  "n",
  "ne",
  "e",
  "se",
  "s",
  "sw",
  "w",
];

interface FreeformPhotoCropStageProps {
  imageSrc: string;
  disabled?: boolean;
  onCropPixelsChange: (pixels: Area | null) => void;
}

interface DragSession {
  handle: FreeformCropHandle;
  pointerId: number;
  startX: number;
  startY: number;
  startCrop: CropRect;
}

export function FreeformPhotoCropStage({
  imageSrc,
  disabled = false,
  onCropPixelsChange,
}: FreeformPhotoCropStageProps) {
  const stageRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<DragSession | null>(null);
  const cropRef = useRef<CropRect | null>(null);
  const [naturalSize, setNaturalSize] = useState({ width: 0, height: 0 });
  const [stageSize, setStageSize] = useState({ width: 0, height: 0 });
  const [crop, setCrop] = useState<CropRect | null>(null);

  const imageRect = containImageRect(
    stageSize.width,
    stageSize.height,
    naturalSize.width,
    naturalSize.height
  );

  cropRef.current = crop;

  const emitPixels = useCallback(
    (nextCrop: CropRect | null, nextImageRect: CropRect) => {
      if (
        !nextCrop ||
        nextImageRect.width <= 0 ||
        naturalSize.width <= 0 ||
        naturalSize.height <= 0
      ) {
        onCropPixelsChange(null);
        return;
      }
      onCropPixelsChange(
        cropRectToPixels(
          nextCrop,
          nextImageRect,
          naturalSize.width,
          naturalSize.height
        )
      );
    },
    [naturalSize.height, naturalSize.width, onCropPixelsChange]
  );

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;

    const updateSize = () => {
      setStageSize({
        width: stage.clientWidth,
        height: stage.clientHeight,
      });
    };
    updateSize();
    const observer = new ResizeObserver(updateSize);
    observer.observe(stage);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (imageRect.width <= 0 || imageRect.height <= 0) return;
    const current = cropRef.current;
    const next = current
      ? clampCropToBounds(current, imageRect, FREEFORM_CROP_MIN_PX)
      : imageRect;
    cropRef.current = next;
    setCrop(next);
    emitPixels(next, imageRect);
  }, [
    emitPixels,
    imageRect.height,
    imageRect.width,
    imageRect.x,
    imageRect.y,
  ]);

  function handleImageLoad(image: HTMLImageElement) {
    if (image.naturalWidth <= 0 || image.naturalHeight <= 0) return;
    setNaturalSize((current) =>
      current.width === image.naturalWidth &&
      current.height === image.naturalHeight
        ? current
        : {
            width: image.naturalWidth,
            height: image.naturalHeight,
          }
    );
  }

  function beginDrag(
    event: ReactPointerEvent<HTMLElement>,
    handle: FreeformCropHandle
  ) {
    if (disabled || !crop) return;
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = {
      handle,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      startCrop: crop,
    };
  }

  function moveDrag(event: ReactPointerEvent<HTMLElement>) {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    event.preventDefault();
    const next = resizeFreeformCrop(
      drag.startCrop,
      drag.handle,
      event.clientX - drag.startX,
      event.clientY - drag.startY,
      imageRect,
      FREEFORM_CROP_MIN_PX
    );
    cropRef.current = next;
    setCrop(next);
    emitPixels(next, imageRect);
  }

  function endDrag(event: ReactPointerEvent<HTMLElement>) {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    dragRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  }

  return (
    <div className="freeform-crop">
      <div ref={stageRef} className="freeform-crop__stage">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={imageSrc}
          alt=""
          className="freeform-crop__image"
          draggable={false}
          onLoad={(event) => handleImageLoad(event.currentTarget)}
          ref={(node) => {
            if (node?.complete) handleImageLoad(node);
          }}
        />
        {crop && imageRect.width > 0 ? (
          <div
            className="freeform-crop__box"
            style={{
              left: crop.x,
              top: crop.y,
              width: crop.width,
              height: crop.height,
            }}
            onPointerDown={(event) => beginDrag(event, "move")}
            onPointerMove={moveDrag}
            onPointerUp={endDrag}
            onPointerCancel={endDrag}
          >
            <span className="freeform-crop__grid" aria-hidden />
            {HANDLES.map((handle) => (
              <button
                key={handle}
                type="button"
                className={`freeform-crop__handle freeform-crop__handle--${handle}`}
                aria-label={`Resize crop ${handle}`}
                disabled={disabled}
                onPointerDown={(event) => beginDrag(event, handle)}
                onPointerMove={moveDrag}
                onPointerUp={endDrag}
                onPointerCancel={endDrag}
              />
            ))}
          </div>
        ) : null}
      </div>
    </div>
  );
}
