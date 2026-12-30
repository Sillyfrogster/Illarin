"use client";

import { Link2, X } from "lucide-react";
import {
  type ClipboardEvent,
  type KeyboardEvent,
  type ReactNode,
  useId,
  useState,
} from "react";
import { TypeMark } from "@/components/browse/TypeMark";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { findPlace } from "@/lib/takedown-send";
import { MOST_PLACES, type Place, placeName } from "@/lib/takedowns";
import { TYPE_LABELS } from "@/lib/work-types";

export function PlaceRow({
  action,
  bare,
  note,
  place,
}: {
  action?: ReactNode;
  bare: boolean;
  note?: ReactNode;
  place: Place;
}) {
  const { link, profile, work } = place;
  return (
    <div className="flex min-w-0 items-center gap-3 rounded-control bg-fill p-2">
      <span className="grid h-14 w-10.5 shrink-0 place-items-center overflow-hidden rounded-chip bg-fill-hover text-mute">
        {work?.cover && !bare ? (
          // biome-ignore lint/performance/noImgElement: The media route already sizes its pictures.
          <img
            alt=""
            className="size-full object-cover object-top"
            src={work.cover}
          />
        ) : work ? (
          <TypeMark className="size-5" type={work.type} />
        ) : (
          <Link2 aria-hidden="true" className="size-4" />
        )}
      </span>
      <span className="min-w-0 flex-1 text-ui leading-snug">
        <span className="line-clamp-2 font-medium wrap-anywhere text-ink">
          {placeName(place)}
        </span>
        <span className="block truncate text-meta text-mute">
          {note ??
            (work
              ? `${TYPE_LABELS[work.type]} by ${work.creator}`
              : profile
                ? "A profile"
                : link.includes("/a/")
                  ? "Nobody can open this now. It may be gone already."
                  : link.includes("/s/")
                    ? "A setup"
                    : "A page on Illarin")}
        </span>
      </span>
      {action}
    </div>
  );
}

export function Places({
  bare,
  label,
  onChange,
  places,
  trouble,
}: {
  bare: boolean;
  label: string;
  onChange: (places: Place[], trouble?: string) => void;
  places: Place[];
  trouble?: string;
}) {
  const id = useId();
  const [typed, setTyped] = useState("");
  const [looking, setLooking] = useState(false);

  async function add(text: string) {
    const links = text.split(/[\s,]+/).filter(Boolean);
    if (!links.length) return;
    setLooking(true);
    const found = await Promise.all(links.map(findPlace));
    setLooking(false);
    const good = found.filter((one) => one !== null && one !== undefined);
    const kept = links.filter((_, at) => !found[at]);
    setTyped(kept.join(" "));
    const all = [...places, ...good];
    onChange(
      all
        .filter(
          (one, at) => all.findIndex((other) => other.link === one.link) === at,
        )
        .slice(0, MOST_PLACES),
      found.includes(undefined)
        ? "That link couldn’t be checked. Try again."
        : kept.length
          ? "That isn’t a link to Illarin, and we can only take down what’s on Illarin."
          : undefined,
    );
  }

  function onKeyDown(event: KeyboardEvent) {
    if (event.key !== "Enter") return;
    event.preventDefault();
    void add(typed);
  }
  function onPaste(event: ClipboardEvent) {
    if (typed) return;
    event.preventDefault();
    const text = event.clipboardData.getData("text");
    setTyped(text.trim());
    void add(text);
  }

  return (
    <div className="grid grid-cols-1 gap-2">
      <label className="text-ui font-medium text-ink" htmlFor={id}>
        {label}
      </label>
      {places.length ? (
        <ul className="m-0 grid list-none grid-cols-1 gap-2 p-0">
          {places.map((place) => (
            <li key={place.link}>
              <PlaceRow
                action={
                  <Button
                    aria-label={`Remove ${placeName(place)}`}
                    onClick={() =>
                      onChange(places.filter((one) => one !== place))
                    }
                    size="icon"
                    variant="ghost"
                  >
                    <X aria-hidden="true" />
                  </Button>
                }
                bare={bare}
                place={place}
              />
            </li>
          ))}
        </ul>
      ) : null}
      <Input
        aria-busy={looking || undefined}
        aria-describedby={trouble ? `${id}-trouble` : undefined}
        aria-invalid={trouble ? true : undefined}
        autoCapitalize="none"
        autoComplete="off"
        className="h-11"
        id={id}
        inputMode="url"
        onBlur={() => void add(typed)}
        onChange={(event) => setTyped(event.target.value)}
        onKeyDown={onKeyDown}
        onPaste={onPaste}
        required={!places.length}
        placeholder={places.length ? "Paste another link" : "Paste its link"}
        spellCheck={false}
        value={typed}
      />
      {trouble ? (
        <p className="text-meta text-stop" id={`${id}-trouble`} role="alert">
          {trouble}
        </p>
      ) : null}
    </div>
  );
}
