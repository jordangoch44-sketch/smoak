import type { Area } from "react-easy-crop";

export interface CropRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type FreeformCropHandle =
  | "move"
  | "n"
  | "s"
  | "e"
  | "w"
  | "ne"
  | "nw"
  | "se"
  | "sw";

export const FREEFORM_CROP_MIN_PX = 44;

export function containImageRect(
  stageWidth: number,
  stageHeight: number,
  imageWidth: number,
  imageHeight: number
): CropRect {
  if (
    stageWidth <= 0 ||
    stageHeight <= 0 ||
    imageWidth <= 0 ||
    imageHeight <= 0
  ) {
    return { x: 0, y: 0, width: 0, height: 0 };
  }

  const scale = Math.min(stageWidth / imageWidth, stageHeight / imageHeight);
  const width = imageWidth * scale;
  const height = imageHeight * scale;
  return {
    x: (stageWidth - width) / 2,
    y: (stageHeight - height) / 2,
    width,
    height,
  };
}

export function clampCropToBounds(
  crop: CropRect,
  bounds: CropRect,
  minSize = FREEFORM_CROP_MIN_PX
): CropRect {
  const minW = Math.min(minSize, Math.max(1, bounds.width));
  const minH = Math.min(minSize, Math.max(1, bounds.height));
  const width = Math.min(Math.max(minW, crop.width), Math.max(1, bounds.width));
  const height = Math.min(
    Math.max(minH, crop.height),
    Math.max(1, bounds.height)
  );
  const x = Math.min(
    Math.max(bounds.x, crop.x),
    bounds.x + bounds.width - width
  );
  const y = Math.min(
    Math.max(bounds.y, crop.y),
    bounds.y + bounds.height - height
  );
  return { x, y, width, height };
}

export function resizeFreeformCrop(
  start: CropRect,
  handle: FreeformCropHandle,
  dx: number,
  dy: number,
  bounds: CropRect,
  minSize = FREEFORM_CROP_MIN_PX
): CropRect {
  if (handle === "move") {
    return clampCropToBounds(
      {
        x: start.x + dx,
        y: start.y + dy,
        width: start.width,
        height: start.height,
      },
      bounds,
      minSize
    );
  }

  let left = start.x;
  let top = start.y;
  let right = start.x + start.width;
  let bottom = start.y + start.height;
  const minW = Math.min(minSize, Math.max(1, bounds.width));
  const minH = Math.min(minSize, Math.max(1, bounds.height));

  if (handle.includes("e")) right = start.x + start.width + dx;
  if (handle.includes("w")) left = start.x + dx;
  if (handle.includes("s")) bottom = start.y + start.height + dy;
  if (handle.includes("n")) top = start.y + dy;

  if (right - left < minW) {
    if (handle.includes("w") && !handle.includes("e")) left = right - minW;
    else right = left + minW;
  }
  if (bottom - top < minH) {
    if (handle.includes("n") && !handle.includes("s")) top = bottom - minH;
    else bottom = top + minH;
  }

  left = Math.max(bounds.x, left);
  top = Math.max(bounds.y, top);
  right = Math.min(bounds.x + bounds.width, right);
  bottom = Math.min(bounds.y + bounds.height, bottom);

  if (right - left < minW) {
    if (handle.includes("w") && !handle.includes("e")) {
      left = Math.max(bounds.x, right - minW);
    } else {
      right = Math.min(bounds.x + bounds.width, left + minW);
    }
  }
  if (bottom - top < minH) {
    if (handle.includes("n") && !handle.includes("s")) {
      top = Math.max(bounds.y, bottom - minH);
    } else {
      bottom = Math.min(bounds.y + bounds.height, top + minH);
    }
  }

  return {
    x: left,
    y: top,
    width: Math.max(1, right - left),
    height: Math.max(1, bottom - top),
  };
}

export function cropRectToPixels(
  crop: CropRect,
  imageRect: CropRect,
  naturalWidth: number,
  naturalHeight: number
): Area {
  if (imageRect.width <= 0 || imageRect.height <= 0) {
    return { x: 0, y: 0, width: naturalWidth, height: naturalHeight };
  }

  const scaleX = naturalWidth / imageRect.width;
  const scaleY = naturalHeight / imageRect.height;
  return {
    x: (crop.x - imageRect.x) * scaleX,
    y: (crop.y - imageRect.y) * scaleY,
    width: crop.width * scaleX,
    height: crop.height * scaleY,
  };
}
