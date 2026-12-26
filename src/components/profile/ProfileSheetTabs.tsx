"use client";

import {
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { FastActivateButton } from "@/components/ui/FastActivateButton";
import { usePrefersReducedMotion } from "@/hooks/usePrefersReducedMotion";
import { cn } from "@/lib/utils";

export type ProfileSheetTabId =
  | "overview"
  | "services"
  | "results"
  | "reviews"
  | "faqs";

const TABS: {
  id: ProfileSheetTabId;
  label: string;
  ariaLabel: string;
}[] = [
  { id: "overview", label: "Overview", ariaLabel: "Overview" },
  { id: "services", label: "Services", ariaLabel: "Services" },
  { id: "results", label: "Results", ariaLabel: "Results" },
  { id: "reviews", label: "Reviews", ariaLabel: "Reviews" },
  { id: "faqs", label: "FAQs", ariaLabel: "FAQs" },
];

type TabBox = { x: number; width: number };

const GLIDE_MS = 460;
const GLIDE_EASING = "cubic-bezier(0.22, 1, 0.36, 1)";

function measureActiveTab(list: HTMLElement): TabBox | null {
  const active = list.querySelector<HTMLElement>(
    '[role="tab"][aria-selected="true"]'
  );
  if (!active || active.offsetWidth < 1) return null;
  return { x: active.offsetLeft, width: active.offsetWidth };
}

function readPillBox(list: HTMLElement, pill: HTMLElement): TabBox | null {
  const listBox = list.getBoundingClientRect();
  const pillBox = pill.getBoundingClientRect();
  if (pillBox.width < 1) return null;
  return {
    x: pillBox.left - listBox.left,
    width: pillBox.width,
  };
}

function paintPill(pill: HTMLElement, box: TabBox) {
  pill.style.width = `${box.width}px`;
  pill.style.transform = `translate3d(${box.x}px, 0, 0)`;
}

function boxesDiffer(a: TabBox, b: TabBox): boolean {
  return Math.abs(a.x - b.x) > 0.5 || Math.abs(a.width - b.width) > 0.5;
}

function playPillGlide(pill: HTMLElement, from: TabBox, to: TabBox) {
  pill.getAnimations().forEach((animation) => animation.cancel());
  paintPill(pill, to);
  const scale = to.width > 0 ? from.width / to.width : 1;
  pill.animate(
    [
      {
        transform: `translate3d(${from.x}px, 0, 0) scaleX(${scale})`,
      },
      {
        transform: `translate3d(${(from.x + to.x) / 2}px, 0, 0) scaleX(${
          (scale + 1) / 2
        }) scaleY(0.86)`,
        offset: 0.42,
      },
      {
        transform: `translate3d(${to.x}px, 0, 0) scaleX(1.04) scaleY(1.04)`,
        offset: 0.78,
      },
      {
        transform: `translate3d(${to.x}px, 0, 0) scaleX(1) scaleY(1)`,
      },
    ],
    { duration: GLIDE_MS, easing: GLIDE_EASING, fill: "none" }
  );
}

interface ProfileSheetTabsProps {
  value: ProfileSheetTabId;
  onChange: (id: ProfileSheetTabId) => void;
  overview: ReactNode;
  services?: ReactNode;
  results?: ReactNode;
  reviews?: ReactNode;
  faqs?: ReactNode;
}

export function ProfileSheetTabs({
  value,
  onChange,
  overview,
  services = null,
  results = null,
  reviews = null,
  faqs = null,
}: ProfileSheetTabsProps) {
  const baseId = useId();
  const reduceMotion = usePrefersReducedMotion();
  const listRef = useRef<HTMLDivElement>(null);
  const pillRef = useRef<HTMLSpanElement>(null);
  const placedRef = useRef(false);
  const [ready, setReady] = useState(false);
  const panels: Record<ProfileSheetTabId, ReactNode> = {
    overview,
    services,
    results,
    reviews,
    faqs,
  };
  const visibleTabs = TABS.filter((tab) => {
    if (tab.id === "results") return results != null;
    if (tab.id === "faqs") return faqs != null;
    return true;
  });
  const visibleTabKey = visibleTabs.map((tab) => tab.id).join(",");

  function onTabKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    const current = visibleTabs.findIndex((tab) => tab.id === value);
    if (current < 0) return;

    let next = current;
    if (event.key === "ArrowRight" || event.key === "ArrowDown") {
      next = (current + 1) % visibleTabs.length;
    } else if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
      next = (current - 1 + visibleTabs.length) % visibleTabs.length;
    } else if (event.key === "Home") {
      next = 0;
    } else if (event.key === "End") {
      next = visibleTabs.length - 1;
    } else {
      return;
    }

    event.preventDefault();
    onChange(visibleTabs[next].id);
    const buttons = event.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>(
      '[role="tab"]'
    );
    buttons?.[next]?.focus();
  }

  useLayoutEffect(() => {
    const list = listRef.current;
    const pill = pillRef.current;
    if (!list || !pill) return;

    const settle = (animate: boolean) => {
      const next = measureActiveTab(list);
      if (!next) return;

      const running = pill
        .getAnimations()
        .some((animation) => animation.playState === "running");
      if (!animate && running) return;

      const from = placedRef.current ? readPillBox(list, pill) : null;
      const shouldGlide =
        animate &&
        !reduceMotion &&
        from != null &&
        boxesDiffer(from, next);

      if (shouldGlide && from) {
        playPillGlide(pill, from, next);
      } else {
        pill.getAnimations().forEach((animation) => animation.cancel());
        paintPill(pill, next);
      }

      placedRef.current = true;
      setReady(true);
    };

    settle(true);

    const observer = new ResizeObserver(() => settle(false));
    observer.observe(list);
    return () => observer.disconnect();
  }, [value, visibleTabKey, reduceMotion]);

  return (
    <div className="profile-sheet-tabs">
      <div
        ref={listRef}
        className="profile-sheet-tabs__list"
        role="tablist"
        aria-label="Specialist profile sections"
      >
        <span
          ref={pillRef}
          className={cn(
            "profile-sheet-tabs__indicator",
            ready && "profile-sheet-tabs__indicator--ready"
          )}
          aria-hidden
        />
        {visibleTabs.map((tab) => {
          const selected = value === tab.id;
          return (
            <FastActivateButton
              key={tab.id}
              role="tab"
              id={`${baseId}-tab-${tab.id}`}
              className={cn(
                "smoac-control profile-sheet-tabs__btn",
                selected && "profile-sheet-tabs__btn--active"
              )}
              aria-selected={selected}
              aria-controls={`${baseId}-panel-${tab.id}`}
              aria-label={tab.ariaLabel}
              tabIndex={selected ? 0 : -1}
              onActivate={() => onChange(tab.id)}
              onKeyDown={onTabKeyDown}
            >
              {tab.label}
            </FastActivateButton>
          );
        })}
      </div>

      {visibleTabs.map((tab) => (
        <div
          key={tab.id}
          id={`${baseId}-panel-${tab.id}`}
          role="tabpanel"
          aria-labelledby={`${baseId}-tab-${tab.id}`}
          hidden={value !== tab.id}
          className="profile-sheet-tabs__panel"
        >
          {panels[tab.id]}
        </div>
      ))}
    </div>
  );
}
