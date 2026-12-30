"use client";

import { type PointerEvent, useId, useState } from "react";
import { cn } from "@/lib/cn";
import { gridOf } from "@/lib/creator-stats";
import { count, reportDate } from "@/lib/report";
import { useTapAway } from "@/lib/use-tap-away";

const lineOf = (values: number[], top: number) =>
  values
    .map((value, at) => {
      const x = (at / Math.max(1, values.length - 1)) * 100;
      return `${at ? "L" : "M"}${x.toFixed(2)} ${(100 - (value / top) * 100).toFixed(2)}`;
    })
    .join("");

export function Spark({
  className,
  tone = "var(--v-accent)",
  values,
}: {
  className?: string;
  tone?: string;
  values: number[];
}) {
  const id = useId();
  const top = Math.max(1, ...values) * 1.08;
  const line = lineOf(values, top);
  return (
    <svg
      aria-hidden="true"
      className={cn("h-8 w-20 overflow-visible", className)}
      preserveAspectRatio="none"
      viewBox="0 0 100 100"
    >
      <linearGradient id={id} x2="0" y2="1">
        <stop stopColor={tone} stopOpacity="0.28" />
        <stop offset="1" stopColor={tone} stopOpacity="0" />
      </linearGradient>
      <path d={`${line}L100 100L0 100Z`} fill={`url(#${id})`} />
      <path
        d={line}
        fill="none"
        stroke={tone}
        strokeLinejoin="round"
        strokeWidth="1.5"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

export function DayChart({
  before,
  days,
  name,
  values,
}: {
  before: number[];
  days: string[];
  name: string;
  values: number[];
}) {
  const id = useId();
  const [at, setAt] = useState<number | null>(null);
  const box = useTapAway<HTMLDivElement>(at !== null, () => setAt(null));
  const grid = gridOf(Math.max(...values, ...before));
  const top = grid[grid.length - 1];
  const last = values.length - 1;
  const dayOf = (index: number) => reportDate(days[index]);
  const point = (event: PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    setAt(
      Math.min(
        last,
        Math.max(
          0,
          Math.round(((event.clientX - box.left) / box.width) * last),
        ),
      ),
    );
  };
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div
        className="staff-plot"
        onPointerDown={point}
        onPointerLeave={(event) => event.pointerType === "mouse" && setAt(null)}
        onPointerMove={point}
        ref={box}
      >
        {[0, ...grid].map((line) => (
          <span
            aria-hidden="true"
            className="staff-plot-line"
            key={line}
            style={{ top: `${100 - (line / top) * 100}%` }}
          >
            <span>{count.format(line)}</span>
          </span>
        ))}
        <svg
          aria-hidden="true"
          preserveAspectRatio="none"
          viewBox="0 0 100 100"
        >
          <linearGradient id={id} x2="0" y2="1">
            <stop stopColor="var(--v-accent)" stopOpacity="0.24" />
            <stop offset="1" stopColor="var(--v-accent)" stopOpacity="0" />
          </linearGradient>
          <path
            d={`${lineOf(values, top)}L100 100L0 100Z`}
            fill={`url(#${id})`}
          />
          <path
            d={lineOf(before, top)}
            fill="none"
            stroke="var(--v-mute)"
            strokeDasharray="3 4"
            strokeOpacity="0.7"
            strokeWidth="1.25"
            vectorEffect="non-scaling-stroke"
          />
          <path
            d={lineOf(values, top)}
            fill="none"
            stroke="var(--v-accent)"
            strokeLinejoin="round"
            strokeWidth="2"
            vectorEffect="non-scaling-stroke"
          />
        </svg>
        {at === null ? null : (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 z-2 border-l border-edge"
            style={{ left: `${(at / last) * 100}%` }}
          >
            <span
              className="absolute -left-[5px] size-2.5 -translate-y-1/2 rounded-full bg-accent ring-2 ring-plane"
              style={{ top: `${100 - (values[at] / top) * 100}%` }}
            />
            <span
              className={cn(
                "absolute top-2 w-max rounded-control bg-fill-hover px-3 py-2 text-meta text-mute shadow-popover",
                at > last / 2 ? "right-3" : "left-3",
              )}
            >
              {dayOf(at)}
              <b className="block text-ui font-semibold text-ink">
                {count.format(values[at])}
              </b>
              {count.format(before[at])} the period before
            </span>
          </div>
        )}
        <input
          aria-label={`${name}, day`}
          aria-valuetext={
            at === null
              ? "No day chosen"
              : `${dayOf(at)}, ${count.format(values[at])}, ${count.format(before[at])} the period before`
          }
          className="staff-keys"
          max={last}
          min={0}
          onBlur={() => setAt(null)}
          onChange={(event) => setAt(Number(event.target.value))}
          onFocus={() => setAt((now) => now ?? last)}
          type="range"
          value={at ?? last}
        />
      </div>
      <div
        aria-hidden="true"
        className="mt-2.5 ml-12 flex justify-between text-meta text-mute"
      >
        {[0, 0.25, 0.5, 0.75].map((share) => (
          <span key={share}>{dayOf(Math.round(share * last))}</span>
        ))}
        <span>Today</span>
      </div>
      <p className="mt-3 ml-12 flex items-center gap-2 text-meta text-mute">
        <svg aria-hidden="true" className="h-2 w-6">
          <path
            d="M0 4H24"
            stroke="currentColor"
            strokeDasharray="3 4"
            strokeWidth="1.25"
          />
        </svg>
        The {values.length} days before
      </p>
    </div>
  );
}

export function DayBars({ days }: { days: number[] }) {
  const top = Math.max(1, ...days);
  return (
    <span aria-hidden="true" className="flex h-8 w-32 items-end gap-0.5">
      {days.map((day, at) => (
        <span
          className={cn(
            "flex-1 rounded-t-[2px]",
            day ? "bg-[var(--rose)]" : "bg-rule/60",
          )}
          // biome-ignore lint/suspicious/noArrayIndexKey: The days never move.
          key={at}
          style={{ height: day ? `${Math.max(10, (day / top) * 100)}%` : 2 }}
        />
      ))}
    </span>
  );
}
