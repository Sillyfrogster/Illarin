import { Globe, Link2 } from "lucide-react";
import { cn, focusRing } from "@/lib/cn";

const PLACES = {
  listed: { Icon: Globe, label: "Public" },
  unlisted: { Icon: Link2, label: "Unlisted" },
} as const;
export type Place = keyof typeof PLACES;

export function PlaceChoice({
  lines,
  onChange,
  value,
}: {
  lines: Record<Place, string>;
  onChange: (place: Place) => void;
  value: Place;
}) {
  return (
    <div className="grid grid-cols-2 gap-3">
      {(Object.keys(PLACES) as Place[]).map((one) => {
        const { Icon, label } = PLACES[one];
        return (
          <button
            aria-pressed={value === one}
            className={cn(
              "grid cursor-pointer content-start gap-1 rounded-(--radius-control) bg-fill p-4 text-left hover:bg-fill-hover aria-pressed:ring-2 aria-pressed:ring-accent",
              focusRing,
            )}
            key={one}
            onClick={() => onChange(one)}
            type="button"
          >
            <Icon
              aria-hidden="true"
              className={cn(
                "mb-2 size-5",
                value === one ? "text-accent" : "text-mute",
              )}
            />
            <span className="text-ui font-semibold text-ink">{label}</span>
            <span className="text-meta text-mute">{lines[one]}</span>
          </button>
        );
      })}
    </div>
  );
}
