"use client";

import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type UIEvent,
} from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { TrainerList } from "@/components/trainers";
import { CloseIcon } from "@/components/ui/icons";
import { marketplaceSpecialtyOptions } from "@/data/marketplace-specialties";
import {
  EXPLORE_PRICE_RANGE,
  formatExplorePriceRangeLabel,
  isFullExplorePriceRange,
} from "@/lib/explore-price-range";
import type { MarketplaceProfessionLanding } from "@/lib/seo/marketplace-slugs";
import { filterTrainers } from "@/lib/trainers";
import type { TrainerFilters } from "@/types";
import type { Trainer } from "@/types/trainer";

const WHEEL_ITEM = 44;
const BODY_CLASS = "seo-browse-open";

type Sheet = "place" | "profession" | "specialty" | "gender";

interface Choice {
  label: string;
  href?: string;
  value: string;
}

interface SeoLandingExperienceProps {
  hero: ReactNode;
  after: ReactNode;
  city: string;
  profession?: MarketplaceProfessionLanding;
  trainers: Trainer[];
  travelingTrainers: Trainer[];
  placeChoices: Choice[];
  professionChoices: Choice[];
  subjectPhrase: string;
  exploreHref: string;
}

function FilterChip({
  kicker,
  active = false,
  disabled = false,
  onClick,
  children,
}: {
  kicker: string;
  active?: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <div className="seo-landing__filter-item">
      <span className="seo-landing__filter-kicker">{kicker}</span>
      <button
        type="button"
        className={
          active
            ? "seo-landing__filter seo-landing__filter--active"
            : "seo-landing__filter"
        }
        onClick={onClick}
        disabled={disabled}
      >
        {children}
      </button>
    </div>
  );
}

const GENDER_CHOICES: Choice[] = [
  { label: "Any", value: "" },
  { label: "Women", value: "female" },
  { label: "Men", value: "male" },
];

const SPECIALTY_CHOICES: Choice[] = [
  { label: "Any specialty", value: "" },
  ...marketplaceSpecialtyOptions.map((specialty) => ({
    label: specialty,
    value: specialty,
  })),
];

function blankFilters(): TrainerFilters {
  return {
    zipCode: "",
    city: "",
    neighborhood: "",
    profession: "",
    specialty: "",
    gender: "",
    priceMin: "",
    priceMax: "",
    serviceType: "",
  };
}

export function SeoLandingExperience({
  hero,
  after,
  city,
  profession,
  trainers,
  travelingTrainers,
  placeChoices,
  professionChoices,
  subjectPhrase,
  exploreHref,
}: SeoLandingExperienceProps) {
  const router = useRouter();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const wheelRef = useRef<HTMLDivElement>(null);
  const cursorRef = useRef(0);
  const lockTop = useRef<number | null>(null);
  const titleId = useId();
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [cursor, setCursor] = useState(0);
  const [specialty, setSpecialty] = useState("");
  const [gender, setGender] = useState("");
  const [priceMin, setPriceMin] = useState<number>(EXPLORE_PRICE_RANGE.min);
  const [priceMax, setPriceMax] = useState<number>(EXPLORE_PRICE_RANGE.max);
  const priceActive = !isFullExplorePriceRange(priceMin, priceMax);
  const filtersActive = Boolean(specialty || gender || priceActive);
  const priceSpan = EXPLORE_PRICE_RANGE.max - EXPLORE_PRICE_RANGE.min || 1;
  const priceMinPct =
    ((priceMin - EXPLORE_PRICE_RANGE.min) / priceSpan) * 100;
  const priceMaxPct =
    ((priceMax - EXPLORE_PRICE_RANGE.min) / priceSpan) * 100;

  const refine = useCallback(
    (list: Trainer[]) => {
      if (!filtersActive) return list;
      return filterTrainers(list, {
        ...blankFilters(),
        specialty,
        gender,
        priceMin: priceActive ? String(priceMin) : "",
        priceMax: priceActive ? String(priceMax) : "",
      });
    },
    [filtersActive, gender, priceActive, priceMax, priceMin, specialty]
  );

  const shown = refine(trainers);
  const shownTraveling = refine(travelingTrainers);

  const setLocked = useCallback((locked: boolean) => {
    document.body.classList.toggle(BODY_CLASS, locked);
    document.documentElement.classList.toggle(BODY_CLASS, locked);
  }, []);

  const closeSheet = useCallback(() => {
    dialogRef.current?.close();
    setSheet(null);
  }, []);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const onClose = () => {
      setLocked(false);
      setSheet(null);
    };
    dialog.addEventListener("close", onClose);
    return () => {
      dialog.removeEventListener("close", onClose);
      setLocked(false);
    };
  }, [setLocked]);

  const choicesFor = useCallback(
    (next: Sheet): Choice[] => {
      if (next === "place") return placeChoices;
      if (next === "profession") return professionChoices;
      if (next === "specialty") return SPECIALTY_CHOICES;
      if (next === "gender") return GENDER_CHOICES;
      return [];
    },
    [placeChoices, professionChoices]
  );

  const selectedValue = useCallback(
    (next: Sheet): string => {
      if (next === "place") return city;
      if (next === "profession") return profession?.searchHeading ?? "";
      if (next === "specialty") return specialty;
      if (next === "gender") return gender;
      return "";
    },
    [city, gender, profession, specialty]
  );

  const scrollCursor = useRef(0);

  const openSheet = useCallback(
    (next: Sheet) => {
      const choices = choicesFor(next);
      const current = selectedValue(next);
      const index = Math.max(
        0,
        choices.findIndex((choice) => choice.value === current)
      );
      scrollCursor.current = index;
      cursorRef.current = index;
      setCursor(index);
      setSheet(next);
      const dialog = dialogRef.current;
      if (dialog && !dialog.open) dialog.showModal();
      setLocked(true);
    },
    [choicesFor, selectedValue, setLocked]
  );

  useLayoutEffect(() => {
    const scroller = wheelRef.current;
    if (!scroller || !sheet) return;
    scroller.scrollTop = scrollCursor.current * WHEEL_ITEM;
  }, [sheet]);

  function selectIndex(index: number) {
    const top = index * WHEEL_ITEM;
    cursorRef.current = index;
    lockTop.current = top;
    setCursor(index);
    wheelRef.current?.scrollTo({ top, behavior: "smooth" });
  }

  function onWheelScroll(event: UIEvent<HTMLDivElement>) {
    const top = event.currentTarget.scrollTop;
    if (lockTop.current != null) {
      if (Math.abs(top - lockTop.current) > 2) return;
      lockTop.current = null;
    }
    const choices = sheet ? choicesFor(sheet) : [];
    const next = Math.max(
      0,
      Math.min(choices.length - 1, Math.round(top / WHEEL_ITEM))
    );
    cursorRef.current = next;
    setCursor(next);
  }

  function applyCursor() {
    if (!sheet) {
      closeSheet();
      return;
    }
    const choice = choicesFor(sheet)[cursorRef.current];
    if (!choice) {
      closeSheet();
      return;
    }
    if (choice.href) {
      router.push(choice.href);
      closeSheet();
      return;
    }
    if (sheet === "specialty") setSpecialty(choice.value);
    if (sheet === "gender") setGender(choice.value);
    closeSheet();
  }

  const sheetTitle =
    sheet === "place"
      ? "Neighborhood"
      : sheet === "profession"
        ? "Profession"
        : sheet === "specialty"
          ? "Specialty"
          : sheet === "gender"
            ? "Gender"
            : "Filter";

  const wheelChoices = sheet ? choicesFor(sheet) : [];
  const genderLabel =
    GENDER_CHOICES.find((choice) => choice.value === gender)?.label ?? "Gender";
  const specialtyLabel = specialty || "Any";

  return (
    <>
      <header className="seo-landing__hero">
        {hero}
        <div className="seo-landing__hero-filters">
          <div className="seo-landing__filters" role="group" aria-label="Filter specialists">
            <FilterChip kicker="Neighborhood" active onClick={() => openSheet("place")}>
              <span>{city}</span>
            </FilterChip>
            <FilterChip
              kicker="Profession"
              active
              onClick={() => openSheet("profession")}
            >
              <span>{profession?.searchHeading ?? "All specialists"}</span>
            </FilterChip>
            <FilterChip
              kicker="Specialty"
              active={Boolean(specialty)}
              onClick={() => openSheet("specialty")}
            >
              <span>{specialtyLabel}</span>
            </FilterChip>
            <FilterChip
              kicker="Gender"
              active={Boolean(gender)}
              onClick={() => openSheet("gender")}
            >
              <span>{gender ? genderLabel : "Any"}</span>
            </FilterChip>
          </div>
          <div className="seo-landing__price-bar">
            <div className="seo-landing__price-bar-head">
              <span className="seo-landing__filter-kicker">Price</span>
              <output className="seo-landing__price-bar-value" aria-live="polite">
                {priceActive
                  ? formatExplorePriceRangeLabel(priceMin, priceMax)
                  : "Any"}
              </output>
            </div>
            <div
              className="seo-landing__price-bar-control"
              role="group"
              aria-label="Price per session"
            >
              <div className="seo-landing__price-bar-rail" aria-hidden>
                <div
                  className="seo-landing__price-bar-fill"
                  style={{
                    left: `${priceMinPct}%`,
                    width: `${Math.max(0, priceMaxPct - priceMinPct)}%`,
                  }}
                />
              </div>
              <input
                className="seo-landing__price-bar-input seo-landing__price-bar-input--min"
                type="range"
                min={EXPLORE_PRICE_RANGE.min}
                max={EXPLORE_PRICE_RANGE.max}
                step={EXPLORE_PRICE_RANGE.step}
                value={priceMin}
                aria-label="Minimum price per session"
                aria-valuemin={EXPLORE_PRICE_RANGE.min}
                aria-valuemax={priceMax}
                aria-valuenow={priceMin}
                onChange={(event) => {
                  const next = Number(event.target.value);
                  setPriceMin(Math.min(next, priceMax));
                }}
              />
              <input
                className="seo-landing__price-bar-input seo-landing__price-bar-input--max"
                type="range"
                min={EXPLORE_PRICE_RANGE.min}
                max={EXPLORE_PRICE_RANGE.max}
                step={EXPLORE_PRICE_RANGE.step}
                value={priceMax}
                aria-label="Maximum price per session"
                aria-valuemin={priceMin}
                aria-valuemax={EXPLORE_PRICE_RANGE.max}
                aria-valuenow={priceMax}
                onChange={(event) => {
                  const next = Number(event.target.value);
                  setPriceMax(Math.max(next, priceMin));
                }}
              />
            </div>
            <div className="seo-landing__price-scale" aria-hidden>
              <span>${EXPLORE_PRICE_RANGE.min}</span>
              <span>${EXPLORE_PRICE_RANGE.max}</span>
            </div>
          </div>
        </div>
      </header>

      <article className="seo-landing__article">
        <section className="seo-landing__section" aria-labelledby="seo-specialists">
          <h2 id="seo-specialists" className="seo-landing__section-title">
            {shown.length > 0
              ? `${shown.length} specialist${shown.length === 1 ? "" : "s"} on SMOAC`
              : filtersActive
                ? "No specialists match these filters"
                : shownTraveling.length > 0
                  ? `No specialists based in ${city} yet`
                  : "Specialists coming soon"}
          </h2>

          {shown.length > 0 ? (
            <TrainerList
              trainers={shown}
              variant="explore"
              impressionSurface="find"
              priorityCount={filtersActive ? 0 : 3}
            />
          ) : filtersActive ? (
            <div className="seo-landing__empty">
              <p>Clear specialty, gender, or price to see everyone in {city}.</p>
              <div className="seo-landing__actions">
                <button
                  type="button"
                  className="seo-landing__cta"
                  onClick={() => {
                    setSpecialty("");
                    setGender("");
                    setPriceMin(EXPLORE_PRICE_RANGE.min);
                    setPriceMax(EXPLORE_PRICE_RANGE.max);
                  }}
                >
                  Clear filters
                </button>
              </div>
            </div>
          ) : (
            <div className="seo-landing__empty">
              <p>
                We&apos;re adding verified {subjectPhrase} in {city}. Search the full
                marketplace or list your practice on SMOAC.
              </p>
              <div className="seo-landing__actions">
                <Link href={exploreHref} className="seo-landing__cta">
                  Explore all specialists
                </Link>
                <Link href="/create-account" className="seo-landing__cta">
                  Become a specialist
                </Link>
              </div>
            </div>
          )}
        </section>

        {shownTraveling.length > 0 ? (
          <section className="seo-landing__section" aria-labelledby="seo-traveling">
            <h2 id="seo-traveling" className="seo-landing__section-title">
              Also travels to {city}
            </h2>
            <p className="seo-landing__section-note">
              Based nearby — these specialists come to clients in {city}.
            </p>
            <TrainerList
              trainers={shownTraveling}
              variant="explore"
              impressionSurface="find"
              priorityCount={0}
            />
          </section>
        ) : null}

        {after}
      </article>

      <dialog
        ref={dialogRef}
        className="seo-browse__dialog seo-landing__sheet"
        aria-labelledby={titleId}
        onClick={(event) => {
          if (event.target === event.currentTarget) closeSheet();
        }}
      >
        <div className="seo-browse__panel">
          <div className="seo-browse__header">
            <h2 id={titleId} className="seo-browse__title">
              {sheetTitle}
            </h2>
            <button
              type="button"
              className="seo-browse__close"
              aria-label="Close"
              onClick={closeSheet}
            >
              <CloseIcon className="h-5 w-5" />
            </button>
          </div>
          <div className="seo-landing__sheet-body">
            <div className="seo-wheel">
              <div className="seo-wheel__highlight" aria-hidden />
              <div
                ref={wheelRef}
                className="seo-wheel__scroller"
                onScroll={onWheelScroll}
              >
                <div className="seo-wheel__pad" aria-hidden />
                {wheelChoices.map((choice, index) => {
                  const className =
                    index === cursor
                      ? "seo-wheel__item seo-wheel__item--selected"
                      : "seo-wheel__item";
                  if (choice.href) {
                    return (
                      <a
                        key={`${choice.label}-${choice.href}`}
                        href={choice.href}
                        className={className}
                        onClick={(event) => {
                          if (
                            event.metaKey ||
                            event.ctrlKey ||
                            event.shiftKey ||
                            event.altKey
                          ) {
                            return;
                          }
                          event.preventDefault();
                          selectIndex(index);
                        }}
                      >
                        {choice.label}
                      </a>
                    );
                  }
                  return (
                    <button
                      key={choice.label}
                      type="button"
                      className={className}
                      onClick={() => selectIndex(index)}
                    >
                      {choice.label}
                    </button>
                  );
                })}
                <div className="seo-wheel__pad" aria-hidden />
              </div>
              <div className="seo-wheel__fade" aria-hidden />
            </div>
            <button type="button" className="seo-landing__sheet-done" onClick={applyCursor}>
              Done
            </button>
          </div>
        </div>
      </dialog>
    </>
  );
}
