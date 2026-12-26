"use client";

import { Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import {
  Sortable,
  SortableItem,
  SortableItemHandle,
} from "@/components/ui/sortable";
import { usePage } from "@/components/work-page/page-context";
import type { DialogueSampleContent } from "@/lib/api/query";
import { movedTo } from "@/lib/item-list";
import { NEW_CHAT, startsChat } from "@/lib/work-view";
import { TextField } from "./fields";
import type { PartFormProps } from "./PartForm";

const YOU = "{{user}}";
const THEM = "{{char}}";

export function DialogueForm({
  content: { turns },
  onChange,
}: PartFormProps<DialogueSampleContent>) {
  const { content } = usePage();
  const ids = turns.map((one, at) => one.id ?? `${at}`);
  const speakers = [
    { value: THEM, label: content.short },
    { value: YOU, label: "You" },
    ...[...new Set(turns.map((one) => one.speaker))]
      .filter((one) => one !== THEM && one !== YOU)
      .map((one) => ({ value: one, label: one || "Nobody" })),
  ];
  const change = (at: number, part: Partial<(typeof turns)[number]>) =>
    onChange(
      {
        turns: turns.map((one, other) =>
          other === at ? { ...one, ...part } : one,
        ),
      },
      `${ids[at]} ${Object.keys(part)}`,
    );
  const add = (speaker: string, text: string) =>
    onChange(
      { turns: [...turns, { id: crypto.randomUUID(), speaker, text }] },
      "add",
    );
  return (
    <div className="max-w-[46rem]">
      <Sortable
        ids={ids}
        labels={(id) => `Line ${ids.indexOf(String(id)) + 1}`}
        onMove={(from, to) =>
          onChange({ turns: movedTo(turns, from, to) }, "move")
        }
      >
        <ol className="m-0 grid list-none gap-6 p-0">
          {turns.map((one, at) => (
            <SortableItem id={ids[at]} key={ids[at]}>
              <div className="mb-1 flex items-center gap-1">
                {startsChat(one.text) ? (
                  <p className="mr-auto text-ui font-semibold text-ink">
                    New chat
                  </p>
                ) : (
                  <Select
                    aria-label={`Who says line ${at + 1}`}
                    className="mr-auto w-auto min-w-36"
                    onValueChange={(speaker) => change(at, { speaker })}
                    options={speakers}
                    value={one.speaker}
                  />
                )}
                {turns.length > 1 ? (
                  <SortableItemHandle label={`Move line ${at + 1}`} />
                ) : null}
                <Button
                  aria-label={`Remove line ${at + 1}`}
                  onClick={() =>
                    onChange(
                      { turns: turns.filter((_, other) => other !== at) },
                      `remove ${ids[at]}`,
                    )
                  }
                  size="icon-compact"
                  variant="ghost"
                >
                  <X aria-hidden="true" />
                </Button>
              </div>
              {startsChat(one.text) ? null : (
                <TextField
                  aria-label={`Line ${at + 1}`}
                  className="min-h-0"
                  counted={false}
                  onText={(text) => change(at, { text })}
                  placeholder="What they say"
                  value={one.text}
                />
              )}
            </SortableItem>
          ))}
        </ol>
      </Sortable>
      <div className="mt-6 flex flex-wrap gap-2">
        <Button
          onClick={() => add(turns.at(-1)?.speaker === YOU ? THEM : YOU, "")}
        >
          <Plus aria-hidden="true" /> New line
        </Button>
        <Button onClick={() => add("", NEW_CHAT)} variant="ghost">
          <Plus aria-hidden="true" /> New chat
        </Button>
      </div>
    </div>
  );
}
