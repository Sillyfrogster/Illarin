"use client";

import { RichText } from "@/components/ui/RichText";
import { Editable } from "@/components/work-page/Editable";
import { Fold, Section } from "@/components/work-page/Section";
import { NOTES_SPOT } from "@/lib/page-view";
import { useBook } from "./book-context";

export function Notes() {
  const { notes } = useBook();
  return (
    <Section id="notes" title="Creator’s notes">
      <div className="max-w-[46rem]">
        <Editable label="notes" spot={NOTES_SPOT}>
          <Fold height={420}>
            <RichText className="reading text-ink/90" text={notes} />
          </Fold>
        </Editable>
      </div>
    </Section>
  );
}
