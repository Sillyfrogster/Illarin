import type { Spot } from "@/lib/text-spot";
import { Editable } from "./Editable";
import { Section } from "./Section";

export function Values({
  id,
  title,
  values,
}: {
  id: string;
  title: string;
  values: { name: string; value: string; spot?: Spot }[];
}) {
  return (
    <Section id={id} title={title}>
      <dl className="m-0 flex flex-wrap gap-x-[clamp(2rem,5cqw,4rem)] gap-y-6">
        {values.map((one) => (
          <div className="flex flex-col-reverse gap-1" key={one.name}>
            <dt className="text-ui text-mute">{one.name}</dt>
            <dd className="fact-value m-0 font-semibold text-ink tabular-nums">
              <Editable label={one.name.toLowerCase()} single spot={one.spot}>
                {one.value}
              </Editable>
            </dd>
          </div>
        ))}
      </dl>
    </Section>
  );
}
