"use client";

import { useState } from "react";
import { ChevronLeft, ChevronRight, Music2, Sparkles } from "lucide-react";

export function ActivityCalendar({
  rows,
}: {
  rows: { date: string; songs: number; actions: number | null }[];
}) {
  const latest = rows.at(-1)?.date ?? "";
  const [month, setMonth] = useState(latest.slice(0, 7));
  const [selected, setSelected] = useState(latest);
  if (!latest)
    return (
      <p className="text-sm text-mdx-fg-muted">
        No daily activity data available.
      </p>
    );
  const first = new Date(`${month}-01T00:00:00Z`);
  const offset = (first.getUTCDay() + 6) % 7;
  const days = new Date(
    Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0),
  ).getUTCDate();
  const byDate = new Map(rows.map((row) => [row.date, row]));
  const day = byDate.get(selected);
  const max = Math.max(1, ...rows.map((row) => row.songs));
  const title = first.toLocaleDateString("en-US", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
  const changeMonth = (direction: number) => {
    const next = new Date(
      Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + direction, 1),
    )
      .toISOString()
      .slice(0, 7);
    setMonth(next);
    setSelected(
      rows.find((row) => row.date.startsWith(next))?.date ?? selected,
    );
  };
  return (
    <div>
      <div className="mb-6 flex items-center justify-between">
        <button
          type="button"
          aria-label="Previous month"
          disabled={month <= rows[0].date.slice(0, 7)}
          onClick={() => changeMonth(-1)}
          className="rounded-lg p-2 hover:bg-neutral-100 disabled:cursor-not-allowed disabled:opacity-25"
        >
          <ChevronLeft className="size-4" />
        </button>
        <p className="text-sm font-medium" aria-live="polite">
          {title}
        </p>
        <button
          type="button"
          aria-label="Next month"
          disabled={month >= latest.slice(0, 7)}
          onClick={() => changeMonth(1)}
          className="rounded-lg p-2 hover:bg-neutral-100 disabled:cursor-not-allowed disabled:opacity-25"
        >
          <ChevronRight className="size-4" />
        </button>
      </div>
      <div className="mb-2 grid grid-cols-7 gap-1 text-center text-[10px] text-mdx-fg-muted">
        {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((name) => (
          <span key={name}>{name}</span>
        ))}
      </div>
      <div
        className="grid grid-cols-7 gap-1.5"
        role="group"
        aria-label="Daily song activity"
      >
        {Array.from({ length: offset }, (_, index) => (
          <span key={`blank-${index}`} />
        ))}
        {Array.from({ length: days }, (_, index) => {
          const date = `${month}-${String(index + 1).padStart(2, "0")}`;
          const row = byDate.get(date);
          const active = selected === date;
          return (
            <button
              key={date}
              type="button"
              disabled={!row}
              aria-label={`${date}: ${row ? `${row.songs} songs generated` : "outside available data"}`}
              aria-pressed={active}
              onClick={() => setSelected(date)}
              className={`relative flex h-12 flex-col items-center justify-center gap-1.5 rounded-md border text-xs transition-colors disabled:cursor-not-allowed disabled:opacity-30 ${active ? "border-neutral-800 bg-white text-neutral-950" : "border-transparent bg-neutral-100/80 hover:border-neutral-300"}`}
            >
              {index + 1}
              <span
                aria-hidden
                className="h-1 w-5 overflow-hidden rounded-full bg-neutral-200/70"
              >
                <span
                  className="block h-full rounded-full bg-green-600"
                  style={{ width: `${row ? (row.songs / max) * 100 : 0}%` }}
                />
              </span>
            </button>
          );
        })}
      </div>
      <p className="mt-3 text-[10px] text-mdx-fg-muted">
        Song activity · Last 30 days · UTC
      </p>
      <div className="mt-6 border-t border-mdx-border pt-5" aria-live="polite">
        <h3 className="mb-4 text-sm font-medium">
          {new Date(`${selected}T00:00:00Z`).toLocaleDateString("en-US", {
            month: "long",
            day: "numeric",
            timeZone: "UTC",
          })}{" "}
          at a glance
        </h3>
        <div className="flex items-center justify-between border-b border-mdx-border py-3 text-xs">
          <span className="flex items-center gap-2 text-mdx-fg-muted">
            <Music2 className="size-3.5" />
            Songs generated
          </span>
          <span className="font-medium tabular-nums">
            {day?.songs.toLocaleString() ?? "—"}
          </span>
        </div>
        <div className="flex items-center justify-between py-3 text-xs">
          <span className="flex items-center gap-2 text-mdx-fg-muted">
            <Sparkles className="size-3.5" />
            AI actions
          </span>
          <span className="font-medium tabular-nums">
            {day?.actions?.toLocaleString() ?? "—"}
          </span>
        </div>
      </div>
    </div>
  );
}
