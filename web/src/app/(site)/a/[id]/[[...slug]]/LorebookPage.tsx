import { LorebookFrame } from "@/components/lorebook/LorebookFrame";
import { always, lorebookView } from "@/lib/lorebook-view";
import { COMPACT } from "@/lib/page-view";
import { COUNT, WorkPageParts, type WorkPageProps } from "./WorkPageParts";

export function LorebookPage(page: WorkPageProps) {
  const lorebook = lorebookView(page.work);
  const { lore } = lorebook;
  const steady = lore.filter(always).reduce((sum, one) => sum + one.tokens, 0);
  return (
    <WorkPageParts
      {...page}
      facts={[
        ...(lore.length
          ? [
              {
                label: lore.length > 1 ? "Entries" : "Entry",
                value: COUNT.format(lore.length),
                to: "entries",
              },
            ]
          : []),
        ...(steady
          ? [
              {
                label: "Always-on tokens",
                value: COMPACT.format(steady),
                to: "chat",
              },
            ]
          : []),
      ]}
    >
      {(frame) => <LorebookFrame {...frame} lorebook={lorebook} />}
    </WorkPageParts>
  );
}
