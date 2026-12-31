"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { TrainerThumbnail } from "@/components/ui/TrainerThumbnail";
import {
  SPECIALIST_JOIN_LANDING_COPY,
  type SpecialistJoinLiveCard,
} from "@/lib/specialist-join-landing";

export function JoinLiveSpecialists({
  cards,
}: {
  cards: SpecialistJoinLiveCard[];
}) {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);

  useEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller) return;

    function updateActive() {
      const node = scrollerRef.current;
      if (!node) return;
      const children = Array.from(node.children) as HTMLElement[];
      if (children.length === 0) return;
      const center = node.scrollLeft + node.clientWidth / 2;
      let next = 0;
      let best = Number.POSITIVE_INFINITY;
      children.forEach((child, index) => {
        const childCenter = child.offsetLeft + child.offsetWidth / 2;
        const distance = Math.abs(childCenter - center);
        if (distance < best) {
          best = distance;
          next = index;
        }
      });
      setActive(next);
    }

    updateActive();
    scroller.addEventListener("scroll", updateActive, { passive: true });
    return () => scroller.removeEventListener("scroll", updateActive);
  }, [cards.length]);

  if (cards.length === 0) return null;

  return (
    <section
      className="join-landing__live"
      aria-labelledby="join-landing-live-title"
    >
      <p className="join-landing__eyebrow">{SPECIALIST_JOIN_LANDING_COPY.liveEyebrow}</p>
      <h2
        id="join-landing-live-title"
        className="join-landing__heading join-landing__live-heading"
        style={{
          display: "flex",
          justifyContent: "flex-start",
          alignItems: "baseline",
          columnGap: "0.4rem",
          lineHeight: 1.5,
          paddingBottom: "0.22em",
          overflow: "visible",
        }}
      >
        <span className="join-landing__live-heading-text">
          {SPECIALIST_JOIN_LANDING_COPY.liveHeadlineLead}
          <span className="join-landing__grad">
            {SPECIALIST_JOIN_LANDING_COPY.liveHeadlineAccent}
          </span>
        </span>
        <span
          className="join-landing__live-dot"
          aria-hidden
          style={{
            display: "inline-block",
            width: "0.58rem",
            height: "0.58rem",
            borderRadius: "999px",
            background: "#39ff87",
          }}
        />
      </h2>
      <p className="join-landing__section-lede">
        {SPECIALIST_JOIN_LANDING_COPY.liveSubline}
      </p>

      <div
        ref={scrollerRef}
        className="join-landing__swipe"
        role="list"
      >
        {cards.map((card, index) => (
          <div key={card.id} className="join-landing__live-slide" role="listitem">
            <Link href={card.href} className="join-landing__live-card">
              <div className="join-landing__live-photo">
                <TrainerThumbnail
                  src={card.image}
                  name={card.name}
                  size="card"
                  priority={index === 0}
                  shimmer={false}
                />
                <span className="join-landing__live-pill">
                  {SPECIALIST_JOIN_LANDING_COPY.livePill}
                </span>
              </div>
              <div className="join-landing__live-body">
                <p className="join-landing__live-name">{card.name}</p>
                <p className="join-landing__live-meta">
                  {card.specialty}
                  {card.neighborhood ? ` · ${card.neighborhood}` : ""}
                </p>
                <div className="join-landing__live-price-row">
                  <p className="join-landing__live-price">{card.priceLabel}</p>
                  <span className="join-landing__live-view">
                    {SPECIALIST_JOIN_LANDING_COPY.viewProfile}
                  </span>
                </div>
              </div>
            </Link>
          </div>
        ))}
      </div>

      {cards.length > 1 ? (
        <div className="join-landing__dots" aria-hidden>
          {cards.map((card, index) => (
            <span
              key={card.id}
              className={
                index === active
                  ? "join-landing__dot join-landing__dot--active"
                  : "join-landing__dot"
              }
            />
          ))}
        </div>
      ) : null}

      <p className="join-landing__live-foot">
        {SPECIALIST_JOIN_LANDING_COPY.liveFoot}
      </p>
    </section>
  );
}
