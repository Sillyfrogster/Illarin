"use client";

import type { ReactNode } from "react";
import { usePage } from "@/components/work-page/page-context";
import { More, Section } from "@/components/work-page/Section";
import { cn, focusRing } from "@/lib/cn";
import { always } from "@/lib/lorebook-view";
import type { LoreEntry } from "@/lib/page-view";

const COUNT = new Intl.NumberFormat("en-US");
const NAMED = 12;

const weigh = (list: LoreEntry[]) =>
  list.reduce((sum, one) => sum + one.tokens, 0);

export function InChat() {
  const { lore } = usePage().content;
  const on = lore.filter((one) => one.on);
  const steady = on.filter(always);
  const waiting = on.filter((one) => !one.always);
  const keyed = waiting.filter((one) => one.keys.length);
  const silent = waiting.filter((one) => !one.keys.length);
  const off = lore.filter((one) => !one.on);
  const about = Math.round(weigh(keyed) / Math.max(1, keyed.length));
  return (
    <Section id="chat" title="In a chat">
      <dl className="runs">
        {steady.length ? (
          <Row label="Always active" list={steady} total={steady.length}>
            {COUNT.format(weigh(steady))} tokens in every message.
          </Row>
        ) : null}
        {keyed.length ? (
          <Row label="Added when mentioned" total={keyed.length}>
            About {COUNT.format(about)} tokens{keyed.length > 1 ? " each" : ""},
            and only when a keyword comes up in the chat.
          </Row>
        ) : null}
        {silent.length ? (
          <Row label="No keywords" total={silent.length}>
            Only an app that searches by meaning adds these by itself.
          </Row>
        ) : null}
        {off.length ? (
          <Row label="Switched off" list={off} total={off.length}>
            Turn on the ones you want in your app.
          </Row>
        ) : null}
      </dl>
    </Section>
  );
}

function Row({
  children,
  label,
  list = [],
  total,
}: {
  children: ReactNode;
  label: string;
  list?: LoreEntry[];
  total: number;
}) {
  const { open } = usePage();
  return (
    <div>
      <dt>
        <span className="dress-name runs-count tabular-nums">
          {COUNT.format(total)}
        </span>
        <span className="font-semibold text-ink">{label}</span>
      </dt>
      <dd>
        <p className="max-w-[34rem] leading-relaxed text-ink/75">{children}</p>
        {list.length ? (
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
        ) : null}
      </dd>
    </div>
  );
}
