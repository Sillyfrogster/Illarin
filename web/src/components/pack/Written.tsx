import { RichText } from "@/components/ui/RichText";
import { Editable } from "@/components/work-page/Editable";
import type { Person } from "@/lib/pack-view";

export function Written({ parts }: { parts: Person["parts"] }) {
  return parts.map((part) => (
    <div className="mt-4" key={part.name}>
      {part.name ? (
        <h4 className="mb-1 text-ui font-semibold text-ink">{part.name}</h4>
      ) : null}
      <Editable
        label={(part.name || "description").toLowerCase()}
        spot={part.spot}
      >
        <RichText
          className="reading text-ink/85"
          text={part.text}
          belowHeading={part.name ? 4 : 3}
        />
      </Editable>
    </div>
  ));
}
