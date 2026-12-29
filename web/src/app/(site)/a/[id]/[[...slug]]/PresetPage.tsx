import { PresetFrame } from "@/components/preset/PresetFrame";
import { APPS } from "@/lib/apps";
import { COMPACT } from "@/lib/page-view";
import { presetView } from "@/lib/preset-view";
import { COUNT, WorkPageParts, type WorkPageProps } from "./WorkPageParts";

// a SillyTavern preset also opens in Lumiverse, but not the other way around
const madeFor = (apps: string[]) =>
  apps.includes("sillytavern") ? APPS.sillytavern : APPS.lumiverse;

export function PresetPage(page: WorkPageProps) {
  const preset = presetView(page.work);
  const { prompts, tokens } = preset;
  const own = madeFor(page.work.appFormats.map((one) => one.id));
  const twins = page.others
    .filter((one) => one.type === "preset")
    .map(({ apps, id, name }) => ({ app: madeFor(apps), id, name }))
    .filter((one) => one.app !== own);
  return (
    <WorkPageParts
      {...page}
      facts={[
        ...(prompts
          ? [
              {
                label: prompts > 1 ? "Prompts" : "Prompt",
                value: COUNT.format(prompts),
                to: "prompts",
              },
            ]
          : []),
        ...(tokens ? [{ label: "Tokens", value: COMPACT.format(tokens) }] : []),
      ]}
    >
      {(frame) => <PresetFrame {...frame} preset={preset} twins={twins} />}
    </WorkPageParts>
  );
}
