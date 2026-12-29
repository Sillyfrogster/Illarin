"use client";

import { FileText, PenLine } from "lucide-react";
import { useEffect, useState } from "react";
import { useOwner } from "@/components/owner/owner-context";
import { PicturePicker } from "@/components/owner/PicturePicker";
import type { EditPart } from "@/components/owner/save-part";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Select } from "@/components/ui/select";
import { fetchPreservedData, type LooseText } from "@/lib/api/query";
import { type LookItem, nameOf } from "@/lib/item-list";
import { NameField, RemoveButton, WrittenField } from "./fields";

const TEXTS = ["description", "personality", "scenario"] as const;
const SAME = "Same as the character’s";
const SHORT = "[--writer-height:4lh]";

type Greeting = { id?: string; name?: string; text: string };

export function useLooseTexts(wanted: boolean): LooseText[] {
  const { work } = useOwner();
  const [loose, setLoose] = useState<LooseText[]>([]);
  useEffect(() => {
    if (!wanted) return;
    void fetchPreservedData(work.id).then((all) =>
      setLoose(all.flatMap((one) => one.texts ?? [])),
    );
  }, [wanted, work.id]);
  return loose;
}

export function LookForm({
  adding,
  fresh,
  item,
  loose,
  onChange,
  onGreetings,
  onPicture,
  onRemove,
  own,
  picture,
  saving,
  unnamed,
}: {
  adding: boolean;
  fresh: boolean;
  item: LookItem;
  loose: LooseText[];
  onChange: (part: Partial<LookItem>) => void;
  onGreetings: (greetings: Greeting[]) => void;
  onPicture: (file: File) => void;
  onRemove: () => void;
  own: EditPart[];
  picture?: string;
  saving: boolean;
  unnamed: string;
}) {
  const look = item.look ?? {};
  const wear = (part: Partial<typeof look>) =>
    onChange({ look: { ...look, ...part } });
  const greetings = own.find((one) => one.id === "greetings")?.content;
  return (
    <div className="grid grid-cols-[6.5rem_minmax(0,1fr)] items-start gap-x-6 gap-y-8 @3xl:grid-cols-[15rem_minmax(0,1fr)] @3xl:gap-x-12">
      <div className="@3xl:sticky @3xl:top-12 @3xl:row-span-2">
        <PicturePicker
          disabled={adding}
          label="cover of this look"
          onPick={onPicture}
          picture={picture}
          saving={saving}
        />
      </div>
      <NameField
        fresh={fresh}
        onChange={(name) => onChange({ name: name || undefined })}
        placeholder={unnamed}
        value={item.name ?? ""}
      />
      <div className="grid grid-cols-1 gap-8 @max-3xl:col-span-2">
        <Opens
          greeting={look.greeting}
          greetings={
            greetings && "texts" in greetings ? (greetings.texts ?? []) : []
          }
          onPick={(greeting) => wear({ greeting })}
          onWrite={onGreetings}
        />
        {TEXTS.map((role) => {
          const part = own.find((one) => one.id === role);
          return (
            <OwnText
              key={role}
              label={part?.name ?? role[0].toUpperCase() + role.slice(1)}
              loose={loose.filter((one) => one.role === role)}
              onText={(text) => wear({ [role]: text || undefined })}
              original={part && "text" in part.content ? part.content.text : ""}
              value={look[role] ?? ""}
            />
          );
        })}
        <RemoveButton onClick={onRemove}>Remove look</RemoveButton>
      </div>
    </div>
  );
}

function OwnText({
  label,
  loose,
  onText,
  original,
  value,
}: {
  label: string;
  loose: LooseText[];
  onText: (text: string) => void;
  original: string;
  value: string;
}) {
  const [writing, setWriting] = useState(Boolean(value));
  const [asked, setAsked] = useState(false);
  const write = (text: string) => {
    setWriting(true);
    onText(text);
  };
  if (!writing && !value)
    return (
      <section>
        <h3 className="font-semibold text-ink">{label}</h3>
        <p className="mt-1 text-ui text-mute">{SAME}</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button
            aria-label={`Write one: ${label.toLowerCase()}`}
            onClick={() => {
              setAsked(true);
              setWriting(true);
            }}
          >
            <PenLine aria-hidden="true" /> Write one
          </Button>
          {original.trim() ? (
            <Button
              aria-label={`Start from a copy of the character’s ${label.toLowerCase()}`}
              onClick={() => {
                setAsked(true);
                write(original);
              }}
            >
              Start from a copy
            </Button>
          ) : null}
          {loose.length ? (
            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <Button>
                    <FileText aria-hidden="true" /> Use text from your file
                  </Button>
                }
              />
              <DropdownMenuContent align="start" className="max-w-80">
                {loose.map((one) => (
                  <DropdownMenuItem
                    key={`${one.name} ${one.text}`}
                    onClick={() => write(one.text)}
                  >
                    <span className="min-w-0">
                      <span className="block truncate">
                        {one.name || one.label}
                      </span>
                      <span className="line-clamp-2 text-meta text-mute">
                        {one.text.slice(0, 160)}
                      </span>
                    </span>
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          ) : null}
        </div>
      </section>
    );
  return (
    <section>
      <div className="mb-2 flex min-h-control items-center justify-between gap-3">
        <h3 className="font-semibold text-ink">{label}</h3>
        <Button
          aria-label={`Use the character’s ${label.toLowerCase()}`}
          className="-mr-3"
          onClick={() => {
            onText("");
            setWriting(false);
          }}
          variant="ghost"
        >
          Use the character’s
        </Button>
      </div>
      <WrittenField
        autoFocus={asked}
        className={SHORT}
        counted
        kit="file"
        label={label}
        onText={write}
        placeholder="Write it here"
        value={value}
      />
    </section>
  );
}

function Opens({
  greeting,
  greetings,
  onPick,
  onWrite,
}: {
  greeting?: string;
  greetings: Greeting[];
  onPick: (id?: string) => void;
  onWrite: (greetings: Greeting[]) => void;
}) {
  const [fresh, setFresh] = useState<string>();
  const at = greetings.findIndex((one) => one.id && one.id === greeting);
  const unwritten = fresh && !greetings.some((one) => one.id === fresh);
  const id = unwritten ? fresh : at < 0 ? undefined : greeting;
  const options = [
    { label: SAME, value: "" },
    ...greetings.flatMap((one, at) =>
      one.id
        ? [
            {
              label: `${at + 1}. ${nameOf({ id: one.id, item: one }) || "Empty"}`,
              value: one.id,
            },
          ]
        : [],
    ),
    ...(unwritten ? [{ label: "New greeting", value: fresh }] : []),
  ];
  return (
    <section>
      <h3 className="mb-3 font-semibold text-ink">Greeting</h3>
      <div className="flex flex-wrap gap-2">
        <Select
          aria-label="Greeting this look opens with"
          className="min-w-0 flex-1 basis-64"
          onValueChange={(next) => {
            setFresh(undefined);
            onPick(next || undefined);
          }}
          options={options}
          value={id ?? ""}
        />
        <Button onClick={() => setFresh(crypto.randomUUID())}>
          <PenLine aria-hidden="true" /> New greeting
        </Button>
      </div>
      {id ? (
        <div className="mt-5" key={id}>
          <WrittenField
            autoFocus={id === fresh}
            className={SHORT}
            counted
            kit="file"
            label="Greeting"
            onText={(text) => {
              if (!unwritten)
                return onWrite(
                  greetings.map((one) =>
                    one.id === id ? { ...one, text } : one,
                  ),
                );
              if (!text) return;
              onWrite([...greetings, { id, text }]);
              onPick(id);
            }}
            placeholder="What the character says first"
            value={unwritten ? "" : greetings[at].text}
          />
          {unwritten ? null : (
            <p className="mt-2 text-meta text-mute">
              This is also one of the character’s greetings.
            </p>
          )}
        </div>
      ) : null}
    </section>
  );
}
