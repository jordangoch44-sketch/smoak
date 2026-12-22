"use client";

import { useId, type ReactNode } from "react";

interface GlyphProps {
  className?: string;
}

function Glyph({
  className,
  children,
}: GlyphProps & { children: ReactNode }) {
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

export function AboutMeHeadingIcon({ className }: GlyphProps) {
  const uid = useId();
  const head = `${uid}-head`;
  const body = `${uid}-body`;

  return (
    <Glyph className={className}>
      <defs>
        <radialGradient id={head} cx="38%" cy="30%" r="72%">
          <stop offset="0%" stopColor="#fff7ed" />
          <stop offset="42%" stopColor="#fdba74" />
          <stop offset="100%" stopColor="#c2410c" />
        </radialGradient>
        <linearGradient id={body} x1="16" y1="16" x2="16" y2="29">
          <stop offset="0%" stopColor="#fed7aa" />
          <stop offset="55%" stopColor="#fb923c" />
          <stop offset="100%" stopColor="#9a3412" />
        </linearGradient>
      </defs>
      <ellipse cx="16" cy="27.4" rx="8.4" ry="1.5" fill="rgba(0,0,0,0.28)" />
      <path
        d="M6.6 26.1c.7-5.4 4.5-8.4 9.4-8.4s8.7 3 9.4 8.4c.1.9-.6 1.6-1.5 1.6H8.1c-.9 0-1.6-.7-1.5-1.6Z"
        fill={`url(#${body})`}
      />
      <path
        d="M8.4 25.4c.8-3.8 3.8-6.1 7.6-6.1 1.4 0 2.7.3 3.8.9"
        stroke="rgba(255,255,255,0.28)"
        strokeWidth="1.1"
        strokeLinecap="round"
      />
      <circle cx="16" cy="11.1" r="5.35" fill={`url(#${head})`} />
      <ellipse
        cx="14.15"
        cy="9.35"
        rx="1.7"
        ry="1.15"
        fill="rgba(255,255,255,0.5)"
      />
    </Glyph>
  );
}

export function SpecialtiesHeadingIcon({ className }: GlyphProps) {
  const uid = useId();
  const star = `${uid}-star`;
  const spark = `${uid}-spark`;

  return (
    <Glyph className={className}>
      <defs>
        <linearGradient id={star} x1="8" y1="4" x2="24" y2="28">
          <stop offset="0%" stopColor="#f5d0fe" />
          <stop offset="45%" stopColor="#c084fc" />
          <stop offset="100%" stopColor="#6d28d9" />
        </linearGradient>
        <linearGradient id={spark} x1="22" y1="3" x2="29" y2="12">
          <stop offset="0%" stopColor="#fff" />
          <stop offset="100%" stopColor="#e9d5ff" />
        </linearGradient>
      </defs>
      <path
        d="M14.4 3.4 17.2 12.1l8.7 2.8-8.7 2.8-2.8 8.7-2.8-8.7L2.9 14.9l8.7-2.8 2.8-8.7Z"
        fill={`url(#${star})`}
      />
      <path
        d="M14.4 6.2 16.2 12.1l5.9 1.9"
        stroke="rgba(255,255,255,0.58)"
        strokeWidth="1.15"
        strokeLinecap="round"
      />
      <path
        d="M24.6 3.2 25.7 6.6l3.4 1.1-3.4 1.1-1.1 3.4-1.1-3.4-3.4-1.1 3.4-1.1 1.1-3.4Z"
        fill={`url(#${spark})`}
      />
    </Glyph>
  );
}

export function RightFitHeadingIcon({ className }: GlyphProps) {
  const uid = useId();
  const left = `${uid}-left`;
  const right = `${uid}-right`;
  const spark = `${uid}-spark`;

  return (
    <Glyph className={className}>
      <defs>
        <radialGradient id={left} cx="35%" cy="30%" r="75%">
          <stop offset="0%" stopColor="#e0e7ff" />
          <stop offset="50%" stopColor="#818cf8" />
          <stop offset="100%" stopColor="#3730a3" />
        </radialGradient>
        <radialGradient id={right} cx="35%" cy="30%" r="75%">
          <stop offset="0%" stopColor="#fce7f3" />
          <stop offset="50%" stopColor="#f472b6" />
          <stop offset="100%" stopColor="#9d174d" />
        </radialGradient>
        <linearGradient id={spark} x1="14" y1="12" x2="18" y2="20">
          <stop offset="0%" stopColor="#fff" />
          <stop offset="100%" stopColor="#fde68a" />
        </linearGradient>
      </defs>
      <circle cx="11.4" cy="11.6" r="4.55" fill={`url(#${left})`} />
      <circle cx="20.6" cy="11.6" r="4.55" fill={`url(#${right})`} />
      <ellipse
        cx="10.05"
        cy="10.05"
        rx="1.35"
        ry="0.9"
        fill="rgba(255,255,255,0.45)"
      />
      <path
        d="M4.6 26.2c.7-4.8 3.5-7.3 6.8-7.3 1.7 0 3.2.6 4.4 1.7v5.6H4.6Z"
        fill={`url(#${left})`}
      />
      <path
        d="M27.4 26.2c-.7-4.8-3.5-7.3-6.8-7.3-1.7 0-3.2.6-4.4 1.7v5.6h11.2Z"
        fill={`url(#${right})`}
      />
      <circle cx="16" cy="22.1" r="3.55" fill={`url(#${spark})`} />
      <path
        d="M14.35 22.15 15.5 23.3 17.8 20.85"
        stroke="#7c2d12"
        strokeWidth="1.45"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Glyph>
  );
}

export function LocationHeadingIcon({ className }: GlyphProps) {
  const uid = useId();
  const pin = `${uid}-pin`;
  const core = `${uid}-core`;

  return (
    <Glyph className={className}>
      <defs>
        <linearGradient id={pin} x1="10" y1="3" x2="22" y2="28">
          <stop offset="0%" stopColor="#a5f3fc" />
          <stop offset="42%" stopColor="#22d3ee" />
          <stop offset="100%" stopColor="#0e7490" />
        </linearGradient>
        <radialGradient id={core} cx="38%" cy="32%" r="70%">
          <stop offset="0%" stopColor="#ecfeff" />
          <stop offset="100%" stopColor="#155e75" />
        </radialGradient>
      </defs>
      <ellipse cx="16" cy="28.1" rx="5.2" ry="1.35" fill="rgba(0,0,0,0.28)" />
      <path
        d="M16 28.2s8.1-7.15 8.1-13.05A8.1 8.1 0 0 0 7.9 15.15C7.9 21.05 16 28.2 16 28.2Z"
        fill={`url(#${pin})`}
      />
      <path
        d="M11.2 9.4c1.3-2.1 3.5-3.3 5.9-3.3"
        stroke="rgba(255,255,255,0.5)"
        strokeWidth="1.15"
        strokeLinecap="round"
      />
      <circle cx="16" cy="14.7" r="3.15" fill={`url(#${core})`} />
      <circle cx="15.15" cy="13.85" r="0.85" fill="rgba(255,255,255,0.55)" />
    </Glyph>
  );
}

export function CredentialsHeadingIcon({ className }: GlyphProps) {
  const uid = useId();
  const medal = `${uid}-medal`;
  const ribbon = `${uid}-ribbon`;

  return (
    <Glyph className={className}>
      <defs>
        <radialGradient id={medal} cx="36%" cy="30%" r="72%">
          <stop offset="0%" stopColor="#fef9c3" />
          <stop offset="48%" stopColor="#facc15" />
          <stop offset="100%" stopColor="#a16207" />
        </radialGradient>
        <linearGradient id={ribbon} x1="10" y1="16" x2="22" y2="29">
          <stop offset="0%" stopColor="#fb7185" />
          <stop offset="100%" stopColor="#9f1239" />
        </linearGradient>
      </defs>
      <path d="M11.2 16.8 8.4 28.2l4.5-2.3 3.1 2.4V18.6Z" fill={`url(#${ribbon})`} />
      <path d="M20.8 16.8 23.6 28.2l-4.5-2.3-3.1 2.4V18.6Z" fill={`url(#${ribbon})`} />
      <circle cx="16" cy="13.2" r="7.15" fill={`url(#${medal})`} />
      <circle
        cx="16"
        cy="13.2"
        r="5.15"
        fill="none"
        stroke="rgba(255,255,255,0.38)"
        strokeWidth="1.05"
      />
      <path
        d="M13.15 13.25 15.1 15.2 19.05 11.2"
        stroke="#7c2d12"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <ellipse
        cx="13.7"
        cy="10.7"
        rx="1.7"
        ry="1.05"
        fill="rgba(255,255,255,0.48)"
      />
    </Glyph>
  );
}

export function CoachingStyleHeadingIcon({ className }: GlyphProps) {
  const uid = useId();
  const track = `${uid}-track`;
  const knob = `${uid}-knob`;

  return (
    <Glyph className={className}>
      <defs>
        <linearGradient id={track} x1="4" y1="10" x2="28" y2="22">
          <stop offset="0%" stopColor="#f9a8d4" />
          <stop offset="100%" stopColor="#7c3aed" />
        </linearGradient>
        <radialGradient id={knob} cx="35%" cy="30%" r="70%">
          <stop offset="0%" stopColor="#fff" />
          <stop offset="45%" stopColor="#f0abfc" />
          <stop offset="100%" stopColor="#a21caf" />
        </radialGradient>
      </defs>
      <rect x="3.8" y="7.6" width="24.4" height="4.1" rx="2.05" fill={`url(#${track})`} />
      <rect x="3.8" y="20.3" width="24.4" height="4.1" rx="2.05" fill={`url(#${track})`} />
      <circle cx="11.4" cy="9.65" r="4.05" fill={`url(#${knob})`} />
      <circle cx="20.8" cy="22.35" r="4.05" fill={`url(#${knob})`} />
      <circle cx="10.3" cy="8.55" r="1.1" fill="rgba(255,255,255,0.72)" />
      <circle cx="19.7" cy="21.25" r="1.1" fill="rgba(255,255,255,0.72)" />
    </Glyph>
  );
}

export function TrainingOptionsHeadingIcon({ className }: GlyphProps) {
  const uid = useId();
  const plate = `${uid}-plate`;
  const bar = `${uid}-bar`;

  return (
    <Glyph className={className}>
      <defs>
        <linearGradient id={plate} x1="4" y1="8" x2="10" y2="24">
          <stop offset="0%" stopColor="#ddd6fe" />
          <stop offset="45%" stopColor="#8b5cf6" />
          <stop offset="100%" stopColor="#4c1d95" />
        </linearGradient>
        <linearGradient id={bar} x1="8" y1="14" x2="24" y2="18">
          <stop offset="0%" stopColor="#f5f3ff" />
          <stop offset="50%" stopColor="#c4b5fd" />
          <stop offset="100%" stopColor="#6d28d9" />
        </linearGradient>
      </defs>
      <rect x="3.3" y="11.1" width="3.1" height="9.8" rx="1.15" fill={`url(#${plate})`} />
      <rect x="6.5" y="8.4" width="3.5" height="15.2" rx="1.25" fill={`url(#${plate})`} />
      <rect x="22" y="8.4" width="3.5" height="15.2" rx="1.25" fill={`url(#${plate})`} />
      <rect x="25.6" y="11.1" width="3.1" height="9.8" rx="1.15" fill={`url(#${plate})`} />
      <rect x="9.6" y="14.35" width="12.8" height="3.3" rx="1.4" fill={`url(#${bar})`} />
      <rect
        x="7.15"
        y="9.5"
        width="1.15"
        height="6.4"
        rx="0.5"
        fill="rgba(255,255,255,0.38)"
      />
    </Glyph>
  );
}

export function PricingHeadingIcon({ className }: GlyphProps) {
  const uid = useId();
  const coin = `${uid}-coin`;
  const rim = `${uid}-rim`;

  return (
    <Glyph className={className}>
      <defs>
        <linearGradient id={coin} x1="8" y1="6" x2="24" y2="26">
          <stop offset="0%" stopColor="#fef3c7" />
          <stop offset="42%" stopColor="#fbbf24" />
          <stop offset="100%" stopColor="#b45309" />
        </linearGradient>
        <linearGradient id={rim} x1="10" y1="8" x2="22" y2="24">
          <stop offset="0%" stopColor="#fff7d6" />
          <stop offset="100%" stopColor="#d97706" />
        </linearGradient>
      </defs>
      <ellipse cx="16" cy="18.6" rx="10.2" ry="9.4" fill="#92400e" />
      <ellipse cx="16" cy="16.4" rx="10.2" ry="9.4" fill={`url(#${rim})`} />
      <ellipse
        cx="16"
        cy="16.4"
        rx="7.35"
        ry="6.7"
        fill={`url(#${coin})`}
      />
      <path
        d="M16 11.15v10.5M18.85 13.05h-3.35a1.85 1.85 0 0 0 0 3.7h1.7a1.85 1.85 0 0 1 0 3.7H13.15"
        stroke="#7c2d12"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <ellipse
        cx="12.55"
        cy="12.55"
        rx="2.35"
        ry="1.15"
        fill="rgba(255,255,255,0.42)"
      />
    </Glyph>
  );
}

export function ClientResultsHeadingIcon({ className }: GlyphProps) {
  const uid = useId();
  const cup = `${uid}-cup`;
  const base = `${uid}-base`;

  return (
    <Glyph className={className}>
      <defs>
        <linearGradient id={cup} x1="8" y1="4" x2="24" y2="22">
          <stop offset="0%" stopColor="#fef9c3" />
          <stop offset="40%" stopColor="#facc15" />
          <stop offset="100%" stopColor="#a16207" />
        </linearGradient>
        <linearGradient id={base} x1="10" y1="22" x2="22" y2="29">
          <stop offset="0%" stopColor="#fde68a" />
          <stop offset="100%" stopColor="#92400e" />
        </linearGradient>
      </defs>
      <path
        d="M9.1 6.3h13.8v6.1c0 4.15-2.85 7.15-6.9 7.15S9.1 16.55 9.1 12.4V6.3Z"
        fill={`url(#${cup})`}
      />
      <path
        d="M9.1 8.1H6.4A3.3 3.3 0 0 0 6.4 14.6H9.1"
        stroke="#eab308"
        strokeWidth="1.7"
        strokeLinecap="round"
      />
      <path
        d="M22.9 8.1h2.7a3.3 3.3 0 0 1 0 6.5h-2.7"
        stroke="#ca8a04"
        strokeWidth="1.7"
        strokeLinecap="round"
      />
      <rect x="14.35" y="19.4" width="3.3" height="3.3" rx="0.6" fill={`url(#${base})`} />
      <rect x="10.4" y="22.5" width="11.2" height="2.5" rx="0.8" fill={`url(#${base})`} />
      <rect x="8.7" y="24.8" width="14.6" height="2.35" rx="0.85" fill={`url(#${base})`} />
      <path
        d="M12.1 8.2h4.4"
        stroke="rgba(255,255,255,0.55)"
        strokeWidth="1.2"
        strokeLinecap="round"
      />
    </Glyph>
  );
}

export function FaqsHeadingIcon({ className }: GlyphProps) {
  const uid = useId();
  const bubble = `${uid}-bubble`;

  return (
    <Glyph className={className}>
      <defs>
        <linearGradient id={bubble} x1="6" y1="4" x2="26" y2="28">
          <stop offset="0%" stopColor="#bae6fd" />
          <stop offset="45%" stopColor="#38bdf8" />
          <stop offset="100%" stopColor="#1d4ed8" />
        </linearGradient>
      </defs>
      <circle cx="16" cy="16" r="11.1" fill={`url(#${bubble})`} />
      <path
        d="M12.15 12.35c.85-2.15 2.55-3.25 4.55-3.25 2.55 0 4.35 1.55 4.35 3.75 0 1.8-1.05 2.85-2.75 3.7-1.05.55-1.5 1.15-1.5 2.25v.45"
        stroke="#0c4a6e"
        strokeWidth="2.35"
        strokeLinecap="round"
      />
      <circle cx="16.7" cy="23.15" r="1.55" fill="#0c4a6e" />
      <ellipse
        cx="12.15"
        cy="11.35"
        rx="2.5"
        ry="1.35"
        fill="rgba(255,255,255,0.38)"
      />
    </Glyph>
  );
}
