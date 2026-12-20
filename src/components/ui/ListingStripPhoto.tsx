"use client";

import { useEffect, useState, type ImgHTMLAttributes } from "react";
import { cn } from "@/lib/utils";

interface ListingStripPhotoProps extends ImgHTMLAttributes<HTMLImageElement> {
  src: string;
}

/** One marketplace card photo. Black shimmer until the file has decoded. */
export function ListingStripPhoto({
  src,
  alt = "",
  className,
  onLoad,
  onError,
  ...rest
}: ListingStripPhotoProps) {
  const [ready, setReady] = useState(false);

  useEffect(() => {
    setReady(false);
  }, [src]);

  return (
    <span className={cn("listing-strip-photo", className)}>
      {ready ? null : <span className="profile-media-shimmer" aria-hidden />}
      <img
        {...rest}
        src={src}
        alt={alt}
        ref={(node) => {
          if (node?.complete && node.naturalWidth > 0) setReady(true);
        }}
        className={cn(
          className,
          "profile-media-fade",
          !ready && "profile-media--pending"
        )}
        onLoad={(event) => {
          setReady(true);
          onLoad?.(event);
        }}
        onError={(event) => {
          onError?.(event);
        }}
      />
    </span>
  );
}
