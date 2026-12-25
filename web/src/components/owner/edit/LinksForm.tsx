"use client";

import { Plus, X } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { FieldListContent, LinkListContent } from "@/lib/api/query";
import type { PartFormProps } from "./PartForm";

const at = <T,>(all: T[], place: number, part: Partial<T>) =>
  all.map((one, other) => (other === place ? { ...one, ...part } : one));

const isAddress = (url: string) => !url || /^https?:\/\/\S+$/i.test(url);

export function LinksForm({
  content: { links },
  onChange,
}: PartFormProps<LinkListContent>) {
  return (
    <Lines
      add="New link"
      all={links}
      fresh={() => ({ id: crypto.randomUUID(), label: "", url: "" })}
      onChange={(next, key) => onChange({ links: next }, key)}
    >
      {(one, place) => (
        <>
          <Input
            aria-label={`Name of link ${place + 1}`}
            onChange={(event) =>
              onChange(
                { links: at(links, place, { label: event.target.value }) },
                `label ${place}`,
              )
            }
            placeholder="Name"
            value={one.label ?? ""}
          />
          <Input
            aria-invalid={isAddress(one.url) ? undefined : true}
            aria-label={`Address of link ${place + 1}`}
            onChange={(event) =>
              onChange(
                { links: at(links, place, { url: event.target.value }) },
                `url ${place}`,
              )
            }
            placeholder="https://"
            type="url"
            value={one.url}
          />
        </>
      )}
    </Lines>
  );
}

export function FactsForm({
  content: { fields },
  onChange,
}: PartFormProps<FieldListContent>) {
  return (
    <Lines
      add="New line"
      all={fields}
      fresh={() => ({ id: crypto.randomUUID(), name: "", value: "" })}
      onChange={(next, key) => onChange({ fields: next }, key)}
    >
      {(one, place) => (
        <>
          <Input
            aria-label={`Name of line ${place + 1}`}
            onChange={(event) =>
              onChange(
                { fields: at(fields, place, { name: event.target.value }) },
                `name ${place}`,
              )
            }
            placeholder="Name"
            value={one.name ?? ""}
          />
          <Input
            aria-label={`Text of line ${place + 1}`}
            onChange={(event) =>
              onChange(
                { fields: at(fields, place, { value: event.target.value }) },
                `value ${place}`,
              )
            }
            placeholder="Text"
            value={one.value}
          />
        </>
      )}
    </Lines>
  );
}

function Lines<T extends { id?: string }>({
  add,
  all,
  children,
  fresh,
  onChange,
}: {
  add: string;
  all: T[];
  children: (one: T, place: number) => ReactNode;
  fresh: () => T;
  onChange: (all: T[], key: string) => void;
}) {
  return (
    <div className="max-w-[46rem]">
      <ul className="m-0 grid list-none gap-3 p-0">
        {all.map((one, place) => (
          <li
            className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)_auto] gap-2"
            key={one.id ?? place}
          >
            {children(one, place)}
            <Button
              aria-label={`Remove line ${place + 1}`}
              onClick={() =>
                onChange(
                  all.filter((_, other) => other !== place),
                  `remove ${place}`,
                )
              }
              size="icon"
              variant="ghost"
            >
              <X aria-hidden="true" />
            </Button>
          </li>
        ))}
      </ul>
      <Button
        className="mt-4"
        onClick={() => onChange([...all, fresh()], "add")}
      >
        <Plus aria-hidden="true" /> {add}
      </Button>
    </div>
  );
}
