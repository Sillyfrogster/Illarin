import { PackFrame } from "@/components/pack/PackFrame";
import { packView } from "@/lib/pack-view";
import { COUNT, WorkPageParts, type WorkPageProps } from "./WorkPageParts";

export function PackPage(page: WorkPageProps) {
  const pack = packView(page.work);
  const scripts = pack.lore.filter((one) => one.script).length;
  const looms = pack.lore.length - pack.people.length - scripts;
  const facts = [
    { total: pack.people.length, one: "Character", to: "people" },
    { total: looms, one: "Loom item", to: "loom" },
    { total: scripts, one: "Regex script", to: "scripts" },
  ].flatMap(({ one, to, total }) =>
    total
      ? [
          {
            label: total === 1 ? one : `${one}s`,
            value: COUNT.format(total),
            to,
          },
        ]
      : [],
  );
  return (
    <WorkPageParts {...page} facts={facts}>
      {(frame) => <PackFrame {...frame} pack={pack} />}
    </WorkPageParts>
  );
}
