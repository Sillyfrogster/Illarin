"use client";

import { RichText } from "@/components/ui/RichText";
import { Fold, Section } from "@/components/work-page/Section";
import { useBook } from "./book-context";

export function Notes() {
  const { notes } = useBook();
  return (
    <Section id="notes" title="Creator’s notes">
      <div className="max-w-[46rem]">
        <Fold height={420}>
          <RichText className="reading text-ink/90" text={notes} />
        </Fold>
      </div>
    </Section>
  );
}
