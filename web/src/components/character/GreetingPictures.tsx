"use client";

import { useState } from "react";
import { Thumbs } from "@/components/work-page/controls";
import { usePage } from "@/components/work-page/page-context";
import { cn, focusRing } from "@/lib/cn";
import { useCharacter } from "./character-context";

export function GreetingPictures() {
  const { change, theme, view } = usePage();
  const { openings } = useCharacter();
  const [at, setAt] = useState(0);
  const id = openings[Math.min(at, openings.length - 1)]?.id;
  if (view.pictures.length < 2 || !id) return null;
  return (
    <>
      <p className="text-ui text-mute">Picture for each greeting</p>
      {openings.length > 1 ? (
        <div className="flex flex-wrap gap-1">
          {openings.map((one, index) => (
            <button
              aria-label={`Greeting ${index + 1}`}
              aria-pressed={index === at}
              className={cn(
                "size-10 cursor-pointer rounded-(--radius-control) text-ui font-medium text-mute tabular-nums hover:bg-fill hover:text-ink aria-pressed:bg-fill aria-pressed:text-ink",
                theme.greetings[one.id] && "text-accent",
                focusRing,
              )}
              key={one.title}
              onClick={() => setAt(index)}
              type="button"
            >
              {index + 1}
            </button>
          ))}
        </div>
      ) : null}
      <Thumbs
        none
        onPick={(picture) => {
          const next = { ...theme.greetings };
          if (picture) next[id] = picture;
          else delete next[id];
          change({ greetings: next });
        }}
        picked={theme.greetings[id]}
      />
    </>
  );
}
