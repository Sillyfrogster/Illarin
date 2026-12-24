"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { AGES, ageAt, type Donor, type Supporter } from "@/lib/support";
import { SupportButterfly } from "./SupportButterfly";
import { SupporterName } from "./SupporterName";

const FIRST_SHOWN = 36;
const FEW = 24;

export function Donors({
  alsoGave,
  donors,
}: {
  alsoGave: string[];
  donors: Donor[];
}) {
  return (
    <>
      <ul className="m-0 flex list-none flex-wrap justify-center gap-x-14 gap-y-10 p-0">
        {donors.map((one) => (
          <li
            className="grid max-w-full min-w-0 content-start justify-items-center text-center"
            key={one.handle}
          >
            <p className="max-w-full text-name-l font-semibold tracking-[-0.02em] text-ink [overflow-wrap:anywhere]">
              {one.handle}
            </p>
            <p className="mt-1 text-article text-ink/80">
              {one.months === 12
                ? "Paid for a whole year"
                : `Paid for ${one.months} ${one.months === 1 ? "month" : "months"}`}
            </p>
            <span className="mt-3 flex max-w-52 flex-wrap justify-center gap-1.5">
              {Array.from({ length: Math.min(12, one.months) }, (_, at) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: They are all the same picture.
                <SupportButterfly className="w-7" key={at} />
              ))}
            </span>
          </li>
        ))}
      </ul>
      {alsoGave.length ? (
        <p className="mx-auto mt-10 max-w-[46rem] text-center text-article text-pretty text-mute">
          {new Intl.ListFormat("en-US").format(alsoGave)} donated too.
        </p>
      ) : null}
    </>
  );
}

export function Supporters({ people }: { people: Supporter[] }) {
  const few = people.length <= FEW;
  return (
    <div
      className={
        few ? "flex flex-wrap justify-center gap-x-6 gap-y-12" : undefined
      }
    >
      {AGES.toReversed().map((age) => (
        <Together
          few={few}
          key={age.months}
          label={age.label}
          months={age.months}
          people={people.filter((one) => ageAt(one.months) === age.months)}
        />
      ))}
    </div>
  );
}

function Together({
  few,
  label,
  months,
  people,
}: {
  few: boolean;
  label: string;
  months: number;
  people: Supporter[];
}) {
  const [all, setAll] = useState(false);
  if (!people.length) return null;
  if (few)
    return (
      <section className="grid w-[calc(50%-0.75rem)] content-start justify-items-center text-center md:w-[calc(33.333%-1rem)]">
        <SupportButterfly className="w-24" months={months} size="large" />
        <h3 className="mt-2 text-ui text-mute">{label}</h3>
        <ul className="m-0 mt-2 grid w-full list-none gap-1 p-0">
          {people.map((one) => (
            <li
              className="truncate text-lede font-medium text-ink"
              key={one.handle}
            >
              <SupporterName still style={one.name}>
                {one.handle}
              </SupporterName>
            </li>
          ))}
        </ul>
      </section>
    );
  const shown = all ? people : people.slice(0, FIRST_SHOWN);
  return (
    <section className="grid items-center gap-x-10 gap-y-3 border-t border-rule/60 py-6 sm:grid-cols-[11rem_minmax(0,1fr)]">
      <h3 className="flex items-center gap-3.5 self-start text-ui font-medium text-mute sm:min-h-10">
        <SupportButterfly className="w-11 shrink-0" months={months} />
        {label}
      </h3>
      <div>
        <ul className="m-0 flex list-none flex-wrap gap-x-7 gap-y-2 p-0">
          {shown.map((one) => (
            <li
              className="max-w-full truncate text-lede font-medium text-ink"
              key={one.handle}
            >
              <SupporterName still style={one.name}>
                {one.handle}
              </SupporterName>
            </li>
          ))}
        </ul>
        {shown.length < people.length ? (
          <Button className="mt-4" onClick={() => setAll(true)}>
            Show all {people.length}
          </Button>
        ) : null}
      </div>
    </section>
  );
}
