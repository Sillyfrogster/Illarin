"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { type FormEvent, useState } from "react";
import { useHeld } from "@/components/staff/held";
import { Face, onDate, Waiting } from "@/components/staff/parts";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { readWriters, switchWriterOff, switchWriterOn } from "@/lib/api/blog";

const FACES = 4;
const WRITERS = ["staff", "blog", "writers"];

export function Writers() {
  const { hold, isHeld } = useHeld();
  const { data, error, refetch } = useQuery({
    queryFn: async () => {
      const { error, value } = await readWriters();
      if (!value) throw new Error(error);
      return value.writers;
    },
    queryKey: WRITERS,
  });
  const shown = data?.filter((one) => !isHeld(`writer ${one.handle}`));
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="ghost">
          Writers
          <span className="ml-1 flex">
            {shown?.slice(0, FACES).map((one) => (
              <Face
                className="-ml-1.5 size-7 rounded-full ring-2 ring-plane"
                handle={one.handle}
                key={one.accountId}
                url={one.avatar?.url ?? null}
              />
            ))}
          </span>
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        className="w-[min(25rem,calc(100vw-2rem))] p-0"
      >
        <h2 className="px-4 pt-4 text-article font-semibold text-ink">
          Writers
        </h2>
        <p className="px-4 pt-1 pb-2 text-meta leading-normal text-mute">
          Admins can always write. These people can too, under their own name.
        </p>
        {shown ? (
          <ul className="m-0 grid list-none p-0 px-2 empty:hidden">
            {shown.map((one) => (
              <li
                className="flex min-h-13 items-center gap-3 rounded-control px-2"
                key={one.accountId}
              >
                <Face
                  className="size-9"
                  handle={one.handle}
                  url={one.avatar?.url ?? null}
                />
                <div className="min-w-0 flex-1 leading-snug">
                  <Link
                    className="block truncate text-ui font-medium text-ink hover:text-accent"
                    href={`/staff/people?open=${one.handle}`}
                  >
                    {one.handle}
                  </Link>
                  <span className="text-meta text-mute">
                    Since {onDate(one.since)}
                    {one.restricted ? ". Profile restricted" : ""}
                  </span>
                </div>
                <Button
                  aria-label={`Remove ${one.handle}`}
                  onClick={() =>
                    hold({
                      about: `writer ${one.handle}`,
                      said: `${one.handle} can’t write for the blog now. Their posts stay.`,
                      send: () => switchWriterOff(one.accountId),
                    })
                  }
                  size="compact"
                  variant="ghost"
                >
                  Remove
                </Button>
              </li>
            ))}
          </ul>
        ) : (
          <Waiting error={error} retry={refetch} />
        )}
        <Add />
      </PopoverContent>
    </Popover>
  );
}

function Add() {
  const client = useQueryClient();
  const [handle, setHandle] = useState("");
  const [wrong, setWrong] = useState("");
  const [busy, setBusy] = useState(false);

  async function add(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    const { error } = await switchWriterOn(handle.trim().replace(/^@/, ""));
    setBusy(false);
    setWrong(error ?? "");
    if (error) return;
    setHandle("");
    await client.invalidateQueries({ queryKey: WRITERS });
  }

  return (
    <form className="mt-2 border-t border-rule/40 p-4" onSubmit={add}>
      <div className="flex gap-2">
        <Input
          aria-describedby={wrong ? "writer-trouble" : undefined}
          aria-invalid={wrong ? true : undefined}
          aria-label="Handle of a new writer"
          autoCapitalize="none"
          onChange={(event) => {
            setHandle(event.target.value);
            setWrong("");
          }}
          placeholder="Handle"
          spellCheck={false}
          value={handle}
        />
        <Button disabled={!handle.trim()} loading={busy} type="submit">
          Add writer
        </Button>
      </div>
      {wrong ? (
        <p
          className="mt-1.5 text-meta text-stop"
          id="writer-trouble"
          role="alert"
        >
          {wrong}
        </p>
      ) : null}
    </form>
  );
}
