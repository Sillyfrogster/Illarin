"use client";

import { useQuery } from "@tanstack/react-query";
import { Lock } from "lucide-react";
import { type CSSProperties, type PointerEvent, useState } from "react";
import { Segmented } from "@/components/ui/segmented";
import { Select } from "@/components/ui/select";
import { Section } from "@/components/work-page/Section";
import { fetchStats } from "@/lib/api/profile";
import type { StatVersion } from "@/lib/api/shapes";
import { type Bar, barsOf, gridOf, type Range } from "@/lib/creator-stats";
import { useTapAway } from "@/lib/use-tap-away";
import { workDisplayName } from "@/lib/work-name";
import { useProfile } from "./profile-context";

const NUMBER = new Intl.NumberFormat("en-US");
const DATE = new Intl.DateTimeFormat("en-US", {
  day: "numeric",
  month: "short",
  timeZone: "UTC",
});

const PERIODS: Record<Range, string> = {
  "30": "in the last 30 days",
  "90": "in the last 90 days",
  "364": "in the last year",
};
// marks closer than this share of the width would cover each other
const APART = 0.055;

const many = (count: number, one: string) =>
  `${NUMBER.format(count)} ${one}${count === 1 ? "" : "s"}`;
const datesOf = (bar: Bar) =>
  bar.from === bar.to
    ? DATE.format(bar.from)
    : `${DATE.format(bar.from)} to ${DATE.format(bar.to)}`;
const sayVersion = (one: StatVersion) =>
  one.initial
    ? `${workDisplayName(one.name)} published`
    : `${workDisplayName(one.name)}, version ${one.number}`;

export function Numbers() {
  const { all } = useProfile();
  const [range, setRange] = useState<Range>("30");
  const [work, setWork] = useState("");
  const [at, setAt] = useState<number | null>(null);
  const { data, isError } = useQuery({
    queryKey: ["account", "stats"],
    queryFn: fetchStats,
    staleTime: 60_000,
  });
  const box = useTapAway<HTMLDivElement>(at !== null, () => setAt(null));
  const works = (all?.items ?? []).filter((one) => one.ownerState !== "draft");
  const covers = Object.fromEntries(
    works.map((one) => [one.id, one.cover?.url]),
  );
  const drawn = data ? barsOf(data, range, work) : null;
  const bar = at === null ? null : drawn?.bars[at];
  return (
    <Section id="numbers" title="Downloads and follows">
      <p className="-mt-5 mb-5 flex items-center gap-1.5 text-meta text-mute">
        <Lock aria-hidden="true" className="size-3.5" /> Only you can see this
      </p>
      <div className="mb-7 flex flex-wrap items-center gap-3">
        <Segmented
          aria-label="How far back"
          onValueChange={(next) => {
            setRange(next);
            setAt(null);
          }}
          options={[
            { value: "30", label: "30 days" },
            { value: "90", label: "90 days" },
            { value: "364", label: "Year" },
          ]}
          value={range}
        />
        {works.length > 1 ? (
          <Select
            aria-label="Which work"
            className="w-56 max-w-full"
            onValueChange={setWork}
            options={[
              { value: "", label: "All works" },
              ...works.map((one) => ({
                value: one.id,
                label: workDisplayName(one.name),
              })),
            ]}
            value={work}
          />
        ) : null}
      </div>
      {isError ? (
        <p className="text-ui text-mute" role="alert">
          Your numbers didn’t load. Reload the page to try again.
        </p>
      ) : drawn ? (
        <div className="numbers" key={`${range}-${work}`} ref={box}>
          <Plot
            at={at}
            bars={drawn.bars}
            before={drawn.before.downloads}
            field="downloads"
            onAt={setAt}
            one="download"
            range={range}
          />
          <Versions bars={drawn.bars} covers={covers} />
          <Plot
            at={at}
            bars={drawn.bars}
            before={drawn.before.follows}
            field="follows"
            onAt={setAt}
            one="new follow"
            range={range}
          />
          <div className="numbers-dates" aria-hidden="true">
            {[0, 0.25, 0.5, 0.75, 1].map((share) => {
              const one =
                drawn.bars[Math.round(share * (drawn.bars.length - 1))];
              return (
                <span key={share} style={{ left: `${share * 100}%` }}>
                  {share === 1 ? "Today" : DATE.format(one.from)}
                </span>
              );
            })}
          </div>
          <input
            aria-label={range === "364" ? "Week" : "Day"}
            aria-valuetext={bar ? sayBar(bar) : "Nothing chosen"}
            className="numbers-keys"
            max={drawn.bars.length - 1}
            min={0}
            onBlur={() => setAt(null)}
            onChange={(event) => setAt(Number(event.target.value))}
            onFocus={() => setAt((now) => now ?? drawn.bars.length - 1)}
            type="range"
            value={at ?? drawn.bars.length - 1}
          />
          {bar && at !== null ? (
            <Reading
              bar={bar}
              covers={covers}
              share={(at + 0.5) / drawn.bars.length}
            />
          ) : null}
        </div>
      ) : (
        <div className="h-80" />
      )}
    </Section>
  );
}

const sayBar = (bar: Bar) =>
  [
    datesOf(bar),
    many(bar.downloads, "download"),
    many(bar.follows, "new follow"),
    ...bar.versions.map(sayVersion),
  ].join(", ");

function Plot({
  at,
  bars,
  before,
  field,
  onAt,
  one,
  range,
}: {
  at: number | null;
  bars: Bar[];
  before: number;
  field: "downloads" | "follows";
  onAt: (at: number | null) => void;
  one: string;
  range: Range;
}) {
  const total = bars.reduce((sum, bar) => sum + bar[field], 0);
  const grid = gridOf(Math.max(...bars.map((bar) => bar[field])));
  const top = grid[grid.length - 1];
  const change = total - before;
  const point = (event: PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const share = (event.clientX - box.left) / box.width;
    onAt(
      Math.min(bars.length - 1, Math.max(0, Math.floor(share * bars.length))),
    );
  };
  return (
    <>
      <p className="mb-3 text-ui text-mute">
        <span className="text-article font-semibold text-ink">
          {many(total, one)}
        </span>{" "}
        {PERIODS[range]}
        {before > 0 && change !== 0
          ? `, ${NUMBER.format(Math.abs(change))} ${change > 0 ? "more" : "fewer"} than the ${range} days before`
          : null}
      </p>
      <div
        className="plot"
        data-field={field}
        data-on={at !== null}
        onPointerDown={point}
        onPointerLeave={(event) => event.pointerType === "mouse" && onAt(null)}
        onPointerMove={point}
        style={{ "--bars": bars.length } as CSSProperties}
      >
        {grid.map((line) => (
          <span
            aria-hidden="true"
            className="plot-line"
            key={line}
            style={{ bottom: `${(line / top) * 100}%` }}
          >
            {NUMBER.format(line)}
          </span>
        ))}
        {bars.map((bar, index) => (
          <span
            aria-hidden="true"
            className="plot-slot"
            data-at={index === at}
            key={bar.from}
          >
            {bar[field] ? (
              <span
                className="plot-bar"
                style={
                  {
                    "--n": index / bars.length,
                    height: `${(bar[field] / top) * 100}%`,
                  } as CSSProperties
                }
              />
            ) : null}
          </span>
        ))}
      </div>
    </>
  );
}

type Covers = Record<string, string | undefined>;

// between the two plots, the covers of the works that got a version, under the day they got it
function Versions({ bars, covers }: { bars: Bar[]; covers: Covers }) {
  const marks: { share: number; versions: StatVersion[] }[] = [];
  bars.forEach((bar, index) => {
    if (!bar.versions.length) return;
    const share = (index + 0.5) / bars.length;
    const last = marks[marks.length - 1];
    if (last && share - last.share < APART) last.versions.push(...bar.versions);
    else marks.push({ share, versions: [...bar.versions] });
  });
  if (!marks.length) return <div className="h-7" />;
  return (
    <div aria-hidden="true" className="plot-versions">
      {marks.map(({ share, versions }) => (
        <span
          className="plot-mark"
          data-more={versions.length > 1}
          key={share}
          style={{ left: `${share * 100}%` }}
        >
          <Cover covers={covers} version={versions[versions.length - 1]} />
        </span>
      ))}
    </div>
  );
}

function Cover({ covers, version }: { covers: Covers; version: StatVersion }) {
  const url = covers[version.workId];
  return url ? (
    // biome-ignore lint/performance/noImgElement: The media route already sizes its pictures.
    <img alt="" className="size-full object-cover object-top" src={url} />
  ) : (
    <b>{workDisplayName(version.name).slice(0, 1)}</b>
  );
}

function Reading({
  bar,
  covers,
  share,
}: {
  bar: Bar;
  covers: Covers;
  share: number;
}) {
  return (
    <div
      aria-hidden="true"
      className="numbers-reading"
      data-left={share > 0.5}
      style={{ "--at": `${share * 100}%` } as CSSProperties}
    >
      <p className="text-meta text-mute">{datesOf(bar)}</p>
      <p className="mt-1 text-ui text-mute">
        <b className="font-semibold text-ink">{NUMBER.format(bar.downloads)}</b>{" "}
        {bar.downloads === 1 ? "download" : "downloads"}
      </p>
      <p className="text-ui text-mute">
        <b className="font-semibold text-ink">{NUMBER.format(bar.follows)}</b>{" "}
        {bar.follows === 1 ? "new follow" : "new follows"}
      </p>
      {bar.versions.length ? (
        <ul className="m-0 mt-2.5 grid list-none grid-cols-1 gap-1.5 p-0">
          {bar.versions.slice(0, 4).map((one) => (
            <li
              className="flex items-center gap-2 text-meta text-ink"
              key={`${one.workId}-${one.number}`}
            >
              <span className="numbers-cover">
                <Cover covers={covers} version={one} />
              </span>
              {sayVersion(one)}
            </li>
          ))}
          {bar.versions.length > 4 ? (
            <li className="text-meta text-mute">
              {bar.versions.length - 4} more
            </li>
          ) : null}
        </ul>
      ) : null}
    </div>
  );
}
