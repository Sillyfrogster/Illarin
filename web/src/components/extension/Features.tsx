"use client";

import { type CSSProperties, useState } from "react";
import { RichText } from "@/components/ui/RichText";
import { Deal, Fold, More, Section } from "@/components/work-page/Section";
import { useExtension } from "./extension-context";

const FIRST = 9;

export function Features() {
  const { intro, told } = useExtension();
  const { after, before, features } = told;
  const [all, setAll] = useState(false);
  const shown =
    all || features.length < FIRST + 3 ? features : features.slice(0, FIRST);
  const written = [intro, before].filter(Boolean).join("\n\n");
  return (
    <Section id="what" title="What it does">
      {written ? (
        <div className="max-w-[46rem]">
          <Fold height={features.length ? 300 : 460}>
            <RichText className="reading text-ink/90" text={written} />
          </Fold>
        </div>
      ) : null}
      {features.length ? (
        <Deal as="ul" className="hand features">
          {shown.map((one, at) => (
            <li
              // biome-ignore lint/suspicious/noArrayIndexKey: Features keep the order they were written in.
              key={at}
              style={{ "--n": at } as CSSProperties}
            >
              {one.name ? (
                <h3 className="mb-1.5 text-[1.125rem] leading-snug font-semibold text-balance text-ink">
                  {one.name}
                </h3>
              ) : null}
              <RichText
                className={
                  one.name
                    ? "leading-relaxed text-ink/75"
                    : "leading-relaxed text-ink/90"
                }
                text={one.text}
              />
            </li>
          ))}
        </Deal>
      ) : null}
      {shown.length < features.length ? (
        <p className="mt-9">
          <More onClick={() => setAll(true)}>Show all {features.length}</More>
        </p>
      ) : null}
      {after ? (
        <div className="mt-10 max-w-[46rem]">
          <Fold height={200}>
            <RichText className="reading text-ink/90" text={after} />
          </Fold>
        </div>
      ) : null}
    </Section>
  );
}
