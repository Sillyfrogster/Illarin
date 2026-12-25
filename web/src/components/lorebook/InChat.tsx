"use client";

import { usePage } from "@/components/work-page/page-context";
import { More, Section } from "@/components/work-page/Section";
import { cn, focusRing } from "@/lib/cn";
import { usesOf } from "@/lib/lorebook-view";
import type { LoreEntry } from "@/lib/page-view";

const COUNT = new Intl.NumberFormat("en-US");
const NAMED = 12;

export function InChat() {
  const { lore } = usePage().content;
  return (
    <Section id="chat" title="In a chat">
      <dl className="runs">
        {usesOf(lore).map((one) => (
          <div key={one.kind}>
            <dt>
              <span className="dress-name runs-count tabular-nums">
                {COUNT.format(one.total)}
              </span>
              <span className="font-semibold text-ink">{one.label}</span>
            </dt>
            <dd>
              <p className="max-w-[34rem] leading-relaxed text-ink/75">
                {one.about}
              </p>
              <Named list={one.named} />
            </dd>
          </div>
        ))}
      </dl>
    </Section>
  );
}

export function Named({ list }: { list: LoreEntry[] }) {
  const { open } = usePage();
  if (!list.length) return null;
  return (
    <ul className="m-0 mt-3 flex list-none flex-wrap gap-x-5 gap-y-1.5 p-0">
      {list.slice(0, NAMED).map((one) => (
        <li className="min-w-0" key={one.id}>
          <button
            className={cn(
              "max-w-full cursor-pointer truncate rounded-chip text-left text-ink underline decoration-ink/25 underline-offset-4 hover:text-accent hover:decoration-accent",
              focusRing,
            )}
            onClick={() => open(one.id)}
            type="button"
          >
            {one.name}
          </button>
        </li>
      ))}
      {list.length > NAMED ? (
        <li>
          <More onClick={() => open(list[NAMED].id)}>
            {COUNT.format(list.length - NAMED)} more
          </More>
        </li>
      ) : null}
    </ul>
  );
}
