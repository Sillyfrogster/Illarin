"use client";

import Link from "next/link";
import { type CSSProperties, useEffect } from "react";
import { usePage } from "@/components/work-page/page-context";
import {
  EditableBlurb,
  EditableName,
  EditName,
  Facts,
  type TopParts,
} from "@/components/work-page/Top";
import { tagHref } from "@/lib/browse-url";
import { cn, focusRing } from "@/lib/cn";
import { workDisplayName } from "@/lib/work-name";
import { SIGNS, setName } from "../set-name";
import { Ending } from "./Around";
import { Bed } from "./Bed";
import { Flier } from "./Flier";
import { Someone } from "./Someone";
import { dropParts, useParts } from "./use-baked";
import { useBedding } from "./use-bedding";
import { useGarden } from "./use-garden";
import { GROWS, useGrowing } from "./use-growing";

const PARTS = ["bud", "trail", "vine", "floor"] as const;
const QUOTED = [...PARTS, "stem1"] as const;

const at = (place: number) => ({ "--at": place }) as CSSProperties;

export function Garden({
  actions,
  children,
  closing,
  creator,
  facts,
  info,
}: TopParts) {
  const { content, editing, Lead, theme, view } = usePage();
  const { bed, cover, figure, lay, look } = useBedding();
  const { flower } = useGarden();
  const { butterfly, side } = theme.garden;
  const own = view.figure?.kind === "wings" ? view.figure : undefined;
  const { now, told } = useGrowing(view.id, 2);
  const grows = GROWS[now];
  const quoted = theme.added.some(({ kind }) => kind === "quote");
  useParts(quoted ? QUOTED : PARTS, now === "grown" || now === "there");
  useEffect(() => dropParts, []);
  const name = setName(workDisplayName(view.name));
  return (
    <div
      className="garden"
      data-flower={flower}
      data-side={side}
      style={
        {
          ...look,
          "--lines": name.lines.length,
          "--long": name.long.toFixed(2),
        } as CSSProperties
      }
    >
      <div className="garden-open garden-field" data-now={now}>
        <div className="garden-scene">
          <Bed grows={grows} lay={lay.behind} onTold={told} />
          <Someone cover={cover} figure={figure} />
          <div aria-hidden="true" className="garden-dusk" />
          <Bed grows={grows} lay={lay.around} onTold={told} />
          {butterfly ? (
            <Flier
              comes={
                now === "there" ? "here" : now === "waiting" ? "never" : "now"
              }
              others={bed.others}
              picture={own?.art ?? "/support/bill.webp"}
              shape={own ? own.width / own.height : 712 / 619}
              facing={side === "left" ? -1 : 1}
              {...bed.perch}
            />
          ) : null}
        </div>
        <div className="garden-words top-words" ref={info}>
          <div className="follow-in" style={at(0)}>
            {creator}
          </div>
          <h1 aria-label={workDisplayName(view.name)} className="garden-name">
            <EditableName>
              {name.lines.map((line) => (
                <span aria-hidden="true" key={line}>
                  {line
                    .split(SIGNS)
                    .map((part, at) =>
                      at % 2 ? <small key={part}>{part}</small> : part,
                    )}{" "}
                </span>
              ))}
            </EditableName>
          </h1>
          <EditableBlurb>
            {content.premise ? (
              <p className="garden-premise follow-in" lang="en" style={at(2)}>
                {content.premise}
              </p>
            ) : null}
          </EditableBlurb>
          {Lead ? <Lead /> : null}
          <div className="garden-acts top-acts">
            <div className="follow-in" style={at(1)}>
              {actions}
            </div>
            <Facts facts={facts} />
          </div>
          <Tags />
          {editing ? <EditName /> : null}
        </div>
      </div>
      {children}
      {closing}
      <Ending />
    </div>
  );
}

function Tags() {
  const { tags } = usePage().view;
  if (!tags.length) return null;
  return (
    <ul className="garden-tags follow-in" style={at(3)}>
      {tags.map((tag) => (
        <li key={tag.value}>
          <Link
            className={cn("garden-tag", focusRing)}
            href={tagHref(tag.value)}
            prefetch={false}
          >
            {tag.label}
          </Link>
        </li>
      ))}
    </ul>
  );
}
