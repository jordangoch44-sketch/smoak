"use client";

import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { cn } from "@/lib/utils";

/** Moving wash while a profile photo or video is still downloading. */
export function ProfileMediaShimmer() {
  return <span className="profile-media-shimmer" aria-hidden />;
}

function nodeHasFrame(node: HTMLImageElement | HTMLVideoElement | null): boolean {
  if (!node) return false;
  if (node instanceof HTMLImageElement) {
    return node.complete && node.naturalWidth > 0;
  }
  return node.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA;
}

/**
 * Stays false until the element has a real frame. Cached files settle on
 * attach, so a fast load does not flash the shimmer.
 */
export function useProfileMediaReady(src: string) {
  const nodeRef = useRef<HTMLImageElement | HTMLVideoElement | null>(null);
  const [ready, setReady] = useState(false);

  const markReady = useCallback(() => {
    setReady(true);
  }, []);

  const bind = useCallback((node: HTMLImageElement | HTMLVideoElement | null) => {
    nodeRef.current = node;
    if (nodeHasFrame(node)) setReady(true);
  }, []);

  useEffect(() => {
    setReady(nodeHasFrame(nodeRef.current));
  }, [src]);

  return { ready, markReady, bind };
}

/** Native photo that stays hidden until it has fully decoded. */
export function ProfileStill({
  src,
  className,
  alt = "",
  style,
  onError,
}: {
  src: string;
  className?: string;
  alt?: string;
  style?: CSSProperties;
  onError?: () => void;
}) {
  const { ready, markReady, bind } = useProfileMediaReady(src);

  return (
    <>
      {ready ? null : <ProfileMediaShimmer />}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        ref={bind}
        src={src}
        alt={alt}
        className={cn("profile-media-fade", className, !ready && "profile-media--pending")}
        style={style}
        draggable={false}
        onLoad={markReady}
        onError={() => {
          if (onError) onError();
          else markReady();
        }}
      />
    </>
  );
}
