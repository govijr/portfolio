"use client";

import { useState } from "react";
import type { ContributionWeek, GitHubStreak } from "../../lib/github-streak";

const LEVEL_OPACITY = [1, 0.4, 0.58, 0.78, 1];
const TICK_ROTATES = [0, 5, 0, -5];

function formatShort(dateString: string) {
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${dateString}T00:00:00Z`));
}

function formatLong(dateString: string) {
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${dateString}T00:00:00Z`));
}

function weekRange(week: ContributionWeek) {
  if (week.start === week.end) return formatLong(week.start);
  return `${formatLong(week.start)} - ${formatLong(week.end)}`;
}

function weekRangeShort(week: ContributionWeek) {
  if (week.start === week.end) return formatShort(week.start);
  return `${formatShort(week.start)} - ${formatShort(week.end)}`;
}

function streakSummary(streak: GitHubStreak) {
  const current =
    streak.current <= 0
      ? "no github streak — yet"
      : streak.current === 1
        ? "1 day github streak"
        : `${streak.current} day github streak`;

  return streak.longest > streak.current
    ? `${current} · ${streak.longest} best this year`
    : current;
}

export default function ContributionGraph({ streak }: { streak: GitHubStreak }) {
  const [hovered, setHovered] = useState<number | null>(null);
  const [selected, setSelected] = useState<number | null>(null);

  const weeks = streak.weeks;
  if (weeks.length === 0) return null;

  const tooltipIndex = hovered ?? selected;
  const tooltipWeek = tooltipIndex !== null ? weeks[tooltipIndex] : null;

  const detailIndex = selected;
  const detailWeek = detailIndex !== null ? weeks[detailIndex] : null;

  const leftPercent =
    tooltipIndex !== null && weeks.length > 1
      ? (tooltipIndex / (weeks.length - 1)) * 100
      : 50;

  return (
    <div className="flex flex-col gap-3">
      <div className="relative pt-8">
        {tooltipWeek && tooltipIndex !== null ? (
          <div
            role="tooltip"
            className="pointer-events-none absolute -top-0 z-10 w-36 -translate-x-1/2 rounded-lg border border-[rgba(23,25,29,0.08)] bg-white px-3 py-2 shadow-[0_8px_24px_rgba(23,25,29,0.12)]"
            style={{
              left: `clamp(4.5rem, ${leftPercent}%, calc(100% - 4.5rem))`,
            }}
          >
            <p className="text-[13px] font-medium text-[#17191d]">
              {weekRangeShort(tooltipWeek)}
            </p>
            <p className="text-[13px] text-[rgba(23,25,29,0.62)]">
              {tooltipWeek.total}{" "}
              {tooltipWeek.total === 1 ? "contribution" : "contributions"}
            </p>
            {selected !== tooltipIndex ? (
              <p className="mt-1 border-t border-[rgba(23,25,29,0.08)] pt-1 text-[12px] text-[rgba(23,25,29,0.46)]">
                click to pin
              </p>
            ) : null}
          </div>
        ) : null}

        <div
          className="flex items-center justify-between"
          onMouseLeave={() => setHovered(null)}
        >
          {weeks.map((week, index) => {
            const empty = week.total === 0;
            const isActive = index === hovered || index === selected;
            return (
              <button
                key={`${week.start}-${week.end}`}
                type="button"
                aria-label={`${weekRange(week)}: ${week.total} contributions`}
                aria-pressed={index === selected}
                onMouseEnter={() => setHovered(index)}
                onFocus={() => setHovered(index)}
                onBlur={() => setHovered(null)}
                onClick={() =>
                  setSelected((prev) => (prev === index ? null : index))
                }
                className="flex h-9 items-center justify-center rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-[rgba(91,108,255,0.6)]"
              >
                <span
                  className={`block h-9 w-[2px] rounded-full lg:w-[3px] ${
                    isActive
                      ? "bg-[#5b6cff]"
                      : empty
                        ? "bg-[rgba(23,25,29,0.12)]"
                        : "bg-[#17191d]"
                  }`}
                  style={{
                    opacity: isActive ? 1 : empty ? 1 : (LEVEL_OPACITY[week.level] ?? 1),
                    rotate: empty
                      ? "0deg"
                      : `${TICK_ROTATES[index % TICK_ROTATES.length]}deg`,
                  }}
                />
              </button>
            );
          })}
        </div>
      </div>

      <div aria-live="polite" className="flex flex-col gap-4">
        {detailWeek && detailIndex !== null ? (
          <div className="flex flex-col gap-1">
            <div className="flex items-center justify-between gap-4">
              <p className="text-[13px] leading-relaxed text-[rgba(23,25,29,0.46)]">
                {weekRange(detailWeek)}
              </p>
              <button
                type="button"
                onClick={() => setSelected(null)}
                aria-label="Clear selected week"
                className="rounded-sm px-1 text-[13px] leading-relaxed text-[rgba(23,25,29,0.46)] outline-none hover:text-[#17191d] focus-visible:ring-2 focus-visible:ring-[rgba(23,25,29,0.4)]"
              >
                ✕
              </button>
            </div>
            <p className="text-[#17191d]">code</p>
            {detailWeek.total === 0 ? (
              <p className="text-[13px] leading-relaxed text-[rgba(23,25,29,0.62)]">
                no contributions that week — quiet week
              </p>
            ) : (
              <>
                <p className="text-[13px] leading-relaxed text-[rgba(23,25,29,0.62)]">
                  {detailWeek.total}{" "}
                  {detailWeek.total === 1 ? "contribution" : "contributions"}{" "}
                  that week ·{" "}
                  {detailWeek.days.filter((day) => day.count > 0).length}{" "}
                  active{" "}
                  {detailWeek.days.filter((day) => day.count > 0).length === 1
                    ? "day"
                    : "days"}
                </p>
                {detailWeek.days
                  .filter((day) => day.count > 0)
                  .map((day) => (
                    <p
                      key={day.date}
                      className="text-[13px] leading-relaxed text-[rgba(23,25,29,0.62)]"
                    >
                      {formatShort(day.date)} — {day.count}{" "}
                      {day.count === 1 ? "contribution" : "contributions"}
                    </p>
                  ))}
              </>
            )}
          </div>
        ) : null}
        <div className="flex flex-col gap-1">
          <p className="text-[13px] leading-relaxed text-[rgba(23,25,29,0.46)]">
            {streakSummary(streak)}
          </p>
          <p className="text-[13px] leading-relaxed text-[rgba(23,25,29,0.46)]">
            {streak.commits} commits · {streak.totalYear} contributions this year
          </p>
        </div>
      </div>
    </div>
  );
}
