"use client";

import { useState } from "react";
import { FastActivateButton } from "@/components/ui/FastActivateButton";
import { ChevronLeftIcon, ChevronRightIcon } from "@/components/ui/icons";
import {
  buildConsultationCalendar,
  CONSULTATION_LEAD_TIME_MESSAGE,
  consultationTimesForDay,
  earliestBookableConsultationMonth,
  isConsultationDayBookable,
  isConsultationSlotBookable,
  isoDate,
  shiftConsultationMonth,
} from "@/lib/consultation-request";
import { cn } from "@/lib/utils";

const WEEKDAYS = ["S", "M", "T", "W", "T", "F", "S"] as const;

export function ConsultationAlternateTime({
  sending,
  onCancel,
  onPropose,
}: {
  sending: boolean;
  onCancel: () => void;
  onPropose: (date: string, time: string) => void;
}) {
  const now = new Date();
  const [month, setMonth] = useState(() =>
    earliestBookableConsultationMonth(now)
  );
  const [dateIso, setDateIso] = useState("");
  const [time, setTime] = useState("");
  const [error, setError] = useState<string | null>(null);
  const calendar = buildConsultationCalendar(month);
  const firstBookableMonth = earliestBookableConsultationMonth(now);
  const currentMonth = now.getMonth();
  const currentYear = now.getFullYear();
  const atFirstMonth =
    month.getFullYear() === firstBookableMonth.getFullYear() &&
    month.getMonth() === firstBookableMonth.getMonth();
  const horizon = new Date(currentYear, currentMonth + 5, 1);
  const atLastMonth =
    month.getFullYear() > horizon.getFullYear() ||
    (month.getFullYear() === horizon.getFullYear() &&
      month.getMonth() >= horizon.getMonth());
  const dayTimeOptions = dateIso ? consultationTimesForDay(dateIso, now) : [];
  const selectedSlotBookable = Boolean(
    dateIso && time && isConsultationSlotBookable(dateIso, time, now)
  );

  return (
    <div className="inquiry-thread__alternate">
      <p className="inquiry-thread__decision-note">
        Choose a time at least 24 hours from now.
      </p>
      <div className="inquiry-calendar inquiry-calendar--thread">
        <div className="inquiry-calendar__nav">
          <FastActivateButton
            className="smoac-control inquiry-calendar__shift"
            aria-label="Previous month"
            disabled={atFirstMonth || sending}
            onActivate={() =>
              setMonth((current) => shiftConsultationMonth(current, -1))
            }
          >
            <ChevronLeftIcon className="h-4 w-4" />
          </FastActivateButton>
          <p className="inquiry-calendar__label">{calendar.label}</p>
          <FastActivateButton
            className="smoac-control inquiry-calendar__shift"
            aria-label="Next month"
            disabled={atLastMonth || sending}
            onActivate={() =>
              setMonth((current) => shiftConsultationMonth(current, 1))
            }
          >
            <ChevronRightIcon className="h-4 w-4" />
          </FastActivateButton>
        </div>
        <div className="inquiry-calendar__weekdays" aria-hidden>
          {WEEKDAYS.map((day, index) => (
            <span key={`${day}-${index}`}>{day}</span>
          ))}
        </div>
        <div className="inquiry-calendar__grid">
          {calendar.cells.map((cell, index) =>
            cell ? (
              <FastActivateButton
                key={cell.iso}
                className={cn(
                  "smoac-control inquiry-calendar__day",
                  cell.iso === dateIso && "inquiry-calendar__day--selected",
                  cell.iso === isoDate(now) && "inquiry-calendar__day--today"
                )}
                disabled={sending || !isConsultationDayBookable(cell.iso, now)}
                aria-pressed={cell.iso === dateIso}
                aria-label={cell.iso}
                onActivate={() => {
                  setDateIso(cell.iso);
                  if (time && !isConsultationSlotBookable(cell.iso, time, now)) {
                    setTime("");
                  }
                  setError(null);
                }}
              >
                {cell.day}
              </FastActivateButton>
            ) : (
              <span key={`empty-${index}`} />
            )
          )}
        </div>
        {dateIso ? (
          <label className="inquiry-calendar__time" htmlFor="consultation-alternate-time">
            <span className="inquiry-sheet__section-title">Choose a time</span>
            <select
              id="consultation-alternate-time"
              className="inquiry-sheet__input"
              value={time}
              disabled={sending}
              onChange={(event) => {
                setTime(event.target.value);
                setError(null);
              }}
            >
              <option value="">Choose a time</option>
              {dayTimeOptions.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
        ) : null}
      </div>
      {error ? <p className="inquiry-thread__error">{error}</p> : null}
      <div className="inquiry-thread__decision-actions">
        <FastActivateButton
          className="smoac-control inquiry-thread__decision-accept"
          disabled={sending || !selectedSlotBookable}
          onActivate={() => {
            if (!isConsultationSlotBookable(dateIso, time)) {
              setError(CONSULTATION_LEAD_TIME_MESSAGE);
              setTime("");
              return;
            }
            onPropose(dateIso, time);
          }}
        >
          Send this time
        </FastActivateButton>
        <FastActivateButton
          className="smoac-control inquiry-thread__decision-decline"
          disabled={sending}
          onActivate={onCancel}
        >
          Cancel
        </FastActivateButton>
      </div>
    </div>
  );
}
