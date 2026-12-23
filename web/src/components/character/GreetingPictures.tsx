"use client";

import { useState } from "react";
import { Thumbs } from "@/components/work-page/Customize";
import { usePage } from "@/components/work-page/page-context";
import { cn, focusRing } from "@/lib/cn";
import { useCharacter } from "./character-context";

export function GreetingPictures() {
  const { change, theme, view } = usePage();
  const { openings } = useCharacter();
  const [at, setAt] = useState(0);
  if (view.pictures.length < 2) return null;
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
                theme.greetings[index] && "text-accent",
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
        onPick={(id) => {
          const next = { ...theme.greetings };
          if (id) next[at] = id;
          else delete next[at];
          change({ greetings: next });
        }}
        picked={theme.greetings[at]}
      />
    </>
  );
}
