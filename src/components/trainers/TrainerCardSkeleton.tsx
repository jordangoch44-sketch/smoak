import type { CSSProperties } from "react";
import { cn } from "@/lib/utils";

/**
 * Layout-matched skeleton for TrainerCard. Reuses the real card shells
 * (.trainer-card-compact below md, .trainer-card-grid at md+) so padding,
 * radii, media boxes, and the copy-stack rhythm are the production geometry —
 * when the real card swaps in, nothing moves.
 *
 * Copy bars mirror TrainerCardDetails' stack (name → profession → location →
 * distance → rating → price) at each variant's real line sizes.
 */
function Bar({
  width,
  height,
  className,
}: {
  width: string;
  height: string;
  className?: string;
}) {
  const style = { width, height } as CSSProperties;
  return <span className={cn("smoac-skeleton-bar", className)} style={style} />;
}

function CompactBars() {
  return (
    <>
      <Bar width="72%" height="1.35rem" />
      <Bar width="54%" height="1.05rem" />
      <Bar width="46%" height="1rem" />
      <Bar width="34%" height="1rem" />
      <Bar width="52%" height="1rem" />
      <Bar width="40%" height="0.9rem" />
    </>
  );
}

function GridBars() {
  return (
    <>
      <Bar width="74%" height="1.45rem" />
      <Bar width="56%" height="1.1rem" />
      <Bar width="44%" height="1rem" />
      <Bar width="36%" height="1rem" />
      <Bar width="52%" height="1rem" />
      <Bar width="42%" height="0.95rem" />
    </>
  );
}

export function TrainerCardSkeleton() {
  return (
    <div
      className="trainer-card trainer-card-skeleton relative w-full min-w-0 max-w-full overflow-hidden"
      aria-hidden="true"
    >
      <article className="trainer-card-compact md:hidden">
        <div className="trainer-card-compact__media smoac-skeleton-fill" />
        <div className="trainer-card-details trainer-card-details--stack trainer-card-compact__body">
          <CompactBars />
        </div>
      </article>
      <article className="trainer-card-grid hidden md:flex">
        <div className="trainer-card-grid__media">
          <div className="trainer-card-skeleton__media-fill smoac-skeleton-fill" />
        </div>
        <div className="trainer-card-details trainer-card-details--stack trainer-card-grid__body">
          <GridBars />
        </div>
      </article>
    </div>
  );
}

/** Same container geometry as TrainerList's explore layout. */
const exploreListLayout =
  "trainer-card-list flex min-w-0 w-full max-w-full flex-col gap-2 md:grid md:grid-cols-2 md:gap-6 xl:grid-cols-3";

export function TrainerCardSkeletonList({
  count = 6,
  className,
}: {
  count?: number;
  className?: string;
}) {
  return (
    <div className={cn(exploreListLayout, className)} aria-hidden="true">
      {Array.from({ length: count }, (_, index) => (
        <TrainerCardSkeleton key={index} />
      ))}
    </div>
  );
}
