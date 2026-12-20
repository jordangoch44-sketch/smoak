"use client";

import { useEffect } from "react";
import {
  trackViewContent,
  type MetaViewContentType,
} from "@/lib/analytics/meta";

export function MetaViewContent({
  contentType,
  contentId,
  city,
  zip,
}: {
  contentType: MetaViewContentType;
  contentId?: string;
  city?: string;
  zip?: string;
}) {
  useEffect(() => {
    trackViewContent({
      content_type: contentType,
      content_ids: contentId?.trim() ? [contentId.trim()] : undefined,
      city,
      zip,
    });
  }, [contentType, contentId, city, zip]);

  return null;
}
