"use client";

import { useId, type ReactNode } from "react";
import { cn } from "@/lib/utils";

export type DashboardSectionIconId =
  | "inquiries"
  | "analytics"
  | "growth"
  | "rankings"
  | "completion"
  | "discovery";

interface DashboardSectionIconProps {
  id: DashboardSectionIconId;
  className?: string;
}

function Glyph({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  return (
    <svg
      className={className}
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden
    >
      {children}
    </svg>
  );
}

/** Compact accordion title icons for specialist Overview sections. */
export function DashboardSectionIcon({
  id,
  className,
}: DashboardSectionIconProps) {
  const uid = useId();
  const glyphClass = cn("dashboard-accordion__section-icon-svg", className);

  switch (id) {
    case "inquiries": {
      const fill = `${uid}-inq`;
      return (
        <Glyph className={glyphClass}>
          <defs>
            <linearGradient id={fill} x1="6" y1="5" x2="26" y2="26">
              <stop offset="0%" stopColor="#fbcfe8" />
              <stop offset="48%" stopColor="#f472b6" />
              <stop offset="100%" stopColor="#9d174d" />
            </linearGradient>
          </defs>
          <path
            d="M7.2 6.2h17.6A3.4 3.4 0 0 1 28.2 9.6v8.4a3.4 3.4 0 0 1-3.4 3.4h-8.3L10.4 26.6v-5.2H7.2A3.4 3.4 0 0 1 3.8 18V9.6A3.4 3.4 0 0 1 7.2 6.2Z"
            fill={`url(#${fill})`}
          />
          <path
            d="M10.2 12.3h11.4M10.2 16.1h7.4"
            stroke="#fff1f2"
            strokeWidth="1.7"
            strokeLinecap="round"
          />
          <path
            d="M8.4 8.1h9.2"
            stroke="rgba(255,255,255,0.4)"
            strokeWidth="1.1"
            strokeLinecap="round"
          />
        </Glyph>
      );
    }
    case "analytics": {
      const bar = `${uid}-bar`;
      return (
        <Glyph className={glyphClass}>
          <defs>
            <linearGradient id={bar} x1="8" y1="6" x2="24" y2="26">
              <stop offset="0%" stopColor="#a5f3fc" />
              <stop offset="50%" stopColor="#22d3ee" />
              <stop offset="100%" stopColor="#0e7490" />
            </linearGradient>
          </defs>
          <rect x="5.2" y="16.4" width="5.1" height="9.4" rx="1.3" fill={`url(#${bar})`} />
          <rect x="13.45" y="8.2" width="5.1" height="17.6" rx="1.3" fill={`url(#${bar})`} />
          <rect x="21.7" y="12.6" width="5.1" height="13.2" rx="1.3" fill={`url(#${bar})`} />
          <rect x="6.05" y="17.3" width="1.3" height="4.4" rx="0.5" fill="rgba(255,255,255,0.4)" />
          <rect x="14.3" y="9.2" width="1.3" height="6.2" rx="0.5" fill="rgba(255,255,255,0.4)" />
        </Glyph>
      );
    }
    case "growth": {
      const line = `${uid}-growth`;
      return (
        <Glyph className={glyphClass}>
          <defs>
            <linearGradient id={line} x1="5" y1="24" x2="27" y2="6">
              <stop offset="0%" stopColor="#86efac" />
              <stop offset="50%" stopColor="#34d399" />
              <stop offset="100%" stopColor="#047857" />
            </linearGradient>
          </defs>
          <path
            d="M5.4 23.4 12.2 16.2l4.5 4.2 9.1-11.2"
            stroke={`url(#${line})`}
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M19.4 9.1h6.5v6.5"
            stroke="#6ee7b7"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle cx="12.2" cy="16.2" r="1.55" fill="#ecfdf5" />
          <circle cx="16.7" cy="20.4" r="1.55" fill="#ecfdf5" />
        </Glyph>
      );
    }
    case "rankings": {
      const gold = `${uid}-gold`;
      const silver = `${uid}-silver`;
      const bronze = `${uid}-bronze`;
      return (
        <Glyph className={glyphClass}>
          <defs>
            <linearGradient id={gold} x1="12" y1="6" x2="20" y2="26">
              <stop offset="0%" stopColor="#fef9c3" />
              <stop offset="100%" stopColor="#ca8a04" />
            </linearGradient>
            <linearGradient id={silver} x1="5" y1="12" x2="12" y2="26">
              <stop offset="0%" stopColor="#f8fafc" />
              <stop offset="100%" stopColor="#64748b" />
            </linearGradient>
            <linearGradient id={bronze} x1="20" y1="14" x2="27" y2="26">
              <stop offset="0%" stopColor="#fdba74" />
              <stop offset="100%" stopColor="#9a3412" />
            </linearGradient>
          </defs>
          <rect x="5.1" y="14.4" width="6.3" height="11.4" rx="1.2" fill={`url(#${silver})`} />
          <rect x="12.85" y="6.4" width="6.3" height="19.4" rx="1.2" fill={`url(#${gold})`} />
          <rect x="20.6" y="17.2" width="6.3" height="8.6" rx="1.2" fill={`url(#${bronze})`} />
          <rect x="13.7" y="7.5" width="1.4" height="6.4" rx="0.5" fill="rgba(255,255,255,0.45)" />
        </Glyph>
      );
    }
    case "completion": {
      const page = `${uid}-page`;
      return (
        <Glyph className={glyphClass}>
          <defs>
            <linearGradient id={page} x1="8" y1="4" x2="24" y2="28">
              <stop offset="0%" stopColor="#ddd6fe" />
              <stop offset="50%" stopColor="#a78bfa" />
              <stop offset="100%" stopColor="#5b21b6" />
            </linearGradient>
          </defs>
          <path
            d="M9.1 4.6h9.3L24.8 11v15.1a2 2 0 0 1-2 2H9.1a2 2 0 0 1-2-2V6.6a2 2 0 0 1 2-2Z"
            fill={`url(#${page})`}
          />
          <path d="M18.4 4.8V11h6.2" fill="#c4b5fd" />
          <path
            d="M11.2 16.3h9.4M11.2 20.3h6.2"
            stroke="#f5f3ff"
            strokeWidth="1.6"
            strokeLinecap="round"
          />
        </Glyph>
      );
    }
    case "discovery": {
      const dial = `${uid}-dial`;
      return (
        <Glyph className={glyphClass}>
          <defs>
            <radialGradient id={dial} cx="36%" cy="30%" r="72%">
              <stop offset="0%" stopColor="#e0f2fe" />
              <stop offset="48%" stopColor="#38bdf8" />
              <stop offset="100%" stopColor="#1d4ed8" />
            </radialGradient>
          </defs>
          <circle cx="16" cy="16" r="10.2" fill={`url(#${dial})`} />
          <circle
            cx="16"
            cy="16"
            r="7.3"
            fill="none"
            stroke="rgba(255,255,255,0.28)"
            strokeWidth="1.1"
          />
          <path
            d="M16 16 21.4 10.4"
            stroke="#eff6ff"
            strokeWidth="2"
            strokeLinecap="round"
          />
          <circle cx="16" cy="16" r="1.7" fill="#eff6ff" />
          <ellipse
            cx="12.6"
            cy="12.2"
            rx="2"
            ry="1.2"
            fill="rgba(255,255,255,0.38)"
          />
        </Glyph>
      );
    }
    default:
      return (
        <Glyph className={glyphClass}>
          <circle cx="16" cy="16" r="8" fill="currentColor" />
        </Glyph>
      );
  }
}
