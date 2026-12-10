"use client";

import { useEffect, useState } from "react";
import {
  formatInquiriesPer100Views,
  type SpecialistListAnalyticsRow,
  type SpecialistListAnalyticsWindow,
} from "@/lib/admin-specialist-list-analytics";

interface AdminSpecialistListAnalyticsProps {
  specialists: ReadonlyArray<{ id: string; name: string }>;
}

export function AdminSpecialistListAnalytics({
  specialists,
}: AdminSpecialistListAnalyticsProps) {
  const [window, setWindow] = useState<SpecialistListAnalyticsWindow>("7d");
  const [byId, setById] = useState<Map<string, SpecialistListAnalyticsRow> | null>(
    null
  );
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    void fetch(`/api/admin/specialist-list-analytics?window=${window}`, {
      credentials: "include",
    })
      .then(async (response) => {
        const body = (await response.json().catch(() => null)) as {
          ok?: boolean;
          message?: string;
          rows?: SpecialistListAnalyticsRow[];
        } | null;
        if (cancelled) return;
        if (!response.ok || !body?.ok || !Array.isArray(body.rows)) {
          setById(null);
          setError(body?.message ?? "Could not load specialist activity.");
          return;
        }
        setById(new Map(body.rows.map((row) => [row.specialistId, row])));
      })
      .catch(() => {
        if (!cancelled) {
          setById(null);
          setError("Could not load specialist activity.");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [window]);

  const pending = loading || (!byId && !error);

  return (
    <section className="admin-specialist-analytics" aria-label="Specialist activity">
      <div className="admin-specialist-analytics__head">
        <div>
          <h3 className="admin-specialist-analytics__title">Activity</h3>
          <p className="admin-specialist-analytics__note">
            A view is a public profile open. An inquiry counts when that
            specialist&apos;s form submits successfully.
          </p>
        </div>
        <label className="admin-email-range">
          <span className="sr-only">Date range</span>
          <select
            className="admin-field admin-field--select"
            value={window}
            onChange={(event) =>
              setWindow(event.target.value as SpecialistListAnalyticsWindow)
            }
            aria-label="Activity date range"
          >
            <option value="7d">Last 7 days</option>
            <option value="30d">Last 30 days</option>
          </select>
        </label>
      </div>

      {error ? <p className="admin-empty">{error}</p> : null}

      <div className="admin-table-wrap">
        <table className="admin-table admin-table--specialist-analytics">
          <thead>
            <tr>
              <th>Name</th>
              <th>Public profile views</th>
              <th>Submitted inquiries</th>
              <th>Inquiries per 100 views</th>
            </tr>
          </thead>
          <tbody>
            {specialists.length === 0 ? (
              <tr>
                <td colSpan={4}>No specialists to show.</td>
              </tr>
            ) : (
              specialists.map((specialist) => {
                const metrics = byId?.get(specialist.id);
                const views = metrics?.profileViews ?? 0;
                const inquiries = metrics?.inquiriesSubmitted ?? 0;
                const rate = metrics?.inquiriesPer100Views ?? null;
                const placeholder = error ? "—" : "…";
                return (
                  <tr key={specialist.id}>
                    <td>{specialist.name}</td>
                    <td>{pending || error ? placeholder : views}</td>
                    <td>{pending || error ? placeholder : inquiries}</td>
                    <td>
                      {pending || error
                        ? placeholder
                        : formatInquiriesPer100Views(rate)}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
