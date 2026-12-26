"use client";

import type { ReactNode } from "react";
import { Section } from "@/components/work-page/Section";
import type { LoomKind } from "@/lib/pack-view";
import { usePack } from "./pack-context";

const COUNT = new Intl.NumberFormat("en-US");

const LOOM: Record<LoomKind, { code?: string; what: string }> = {
  "Narrative styles": {
    code: "{{loomStyle}}",
    what: "They set how replies are written.",
  },
  Utilities: {
    code: "{{loomUtils}}",
    what: "They are extra instructions for the AI.",
  },
  Retrofits: {
    code: "{{loomRetrofits}}",
    what: "They change or add to what is already in the prompt.",
  },
  Tools: {
    what: "Your council uses them before each reply, once you give them to a member.",
  },
};

export function Use() {
  const { looms, lore, people } = usePack();
  const scripts = lore.filter((one) => one.script).length;
  return (
    <Section id="use" title="In Lumiverse">
      <dl className="runs">
        {people.length ? (
          <Row
            label={people.length === 1 ? "Character" : "Characters"}
            total={people.length}
          >
            {people.length === 1
              ? "Use this character as the voice that writes your replies, or add them to your council, which advises the AI before each reply."
              : "Use one as the voice that writes your replies, or add several to your council, which advises the AI before each reply."}
          </Row>
        ) : null}
        {looms.map(({ entries, name }) => (
          <Row
            key={name}
            label={
              entries.length === 1
                ? name.replace(/(ie)?s$/, (_, y) => (y ? "y" : ""))
                : name
            }
            total={entries.length}
          >
            {LOOM[name as LoomKind].what}
            {LOOM[name as LoomKind].code ? (
              <>
                {" "}
                The ones you select fill in{" "}
                <code className="text-ink">{LOOM[name as LoomKind].code}</code>{" "}
                in your preset.
              </>
            ) : null}
          </Row>
        ))}
        {scripts ? (
          <Row
            label={scripts === 1 ? "Regex script" : "Regex scripts"}
            total={scripts}
          >
            They change text in your chats. You find them in a folder with the
            pack’s name.
          </Row>
        ) : null}
      </dl>
    </Section>
  );
}

function Row({
  children,
  label,
  total,
}: {
  children: ReactNode;
  label: string;
  total: number;
}) {
  return (
    <div>
      <dt>
        <span className="dress-name runs-count tabular-nums">
          {COUNT.format(total)}
        </span>
        <span className="font-semibold text-ink">{label}</span>
      </dt>
      <dd>
        <p className="max-w-[38rem] leading-relaxed text-ink/75">{children}</p>
      </dd>
    </div>
  );
}
