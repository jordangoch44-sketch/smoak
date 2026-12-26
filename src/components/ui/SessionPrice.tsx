"use client";

import { cn, formatPrice } from "@/lib/utils";
import {
  hasSessionPrice,
  normalizeSessionPriceRange,
  resolveTrainerSessionPriceRange,
  type SessionPriceSource,
} from "@/lib/session-price";

export type SessionPriceVariant = "compact" | "grid" | "hero" | "stat";
export type SessionPriceReveal = "wait" | "play";

interface SessionPriceProps {
  trainer?: SessionPriceSource;
  min?: number;
  max?: number;
  variant?: SessionPriceVariant;
  className?: string;
  /** Odometer roll after a specialist card tap. */
  reveal?: SessionPriceReveal;
}

const ODOMETER_REEL = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9];

function OdometerDigit({
  digit,
  play,
  order,
}: {
  digit: number;
  play: boolean;
  order: number;
}) {
  const offset = play ? 10 + digit : 0;
  return (
    <span className="session-price__odometer-digit" aria-hidden>
      <span
        className="session-price__odometer-reel"
        style={{
          transform: `translateY(-${offset}em)`,
          transitionDelay: play ? `${order * 45}ms` : "0ms",
        }}
      >
        {ODOMETER_REEL.map((value, index) => (
          <span key={`${value}-${index}`} className="session-price__odometer-face">
            {value}
          </span>
        ))}
      </span>
    </span>
  );
}

function OdometerAmount({
  value,
  play,
  orderStart,
}: {
  value: number;
  play: boolean;
  orderStart: number;
}) {
  const label = formatPrice(value);
  const digits = String(value);
  return (
    <>
      <span className="session-price__odometer-symbol">$</span>
      {digits.split("").map((char, index) => (
        <OdometerDigit
          key={`${label}-${index}`}
          digit={Number(char)}
          play={play}
          order={orderStart + index}
        />
      ))}
    </>
  );
}

/** Listing session rate — "$80–$120 / session" with a soft-green dollar amount */
export function SessionPrice({
  trainer,
  min,
  max,
  variant = "grid",
  className,
  reveal,
}: SessionPriceProps) {
  const range = trainer
    ? resolveTrainerSessionPriceRange(trainer)
    : normalizeSessionPriceRange(min ?? 0, max ?? min ?? 0);
  if (!hasSessionPrice(range)) return null;

  const amount =
    range.min === range.max
      ? formatPrice(range.max)
      : `${formatPrice(range.min)}–${formatPrice(range.max)}`;
  const rolling = reveal === "wait" || reveal === "play";
  const play = reveal === "play";

  return (
    <span
      className={cn("session-price", `session-price--${variant}`, className)}
    >
      <span className="session-price__amount">
        {rolling ? (
          <>
            <span className="sr-only">{amount}</span>
            <span className="session-price__odometer" aria-hidden>
              <OdometerAmount
                value={range.min}
                play={play}
                orderStart={0}
              />
              {range.min === range.max ? null : (
                <>
                  <span className="session-price__odometer-symbol">–</span>
                  <OdometerAmount
                    value={range.max}
                    play={play}
                    orderStart={String(range.min).length}
                  />
                </>
              )}
            </span>
          </>
        ) : (
          amount
        )}
      </span>
      <span className="session-price__suffix"> / session</span>
    </span>
  );
}
