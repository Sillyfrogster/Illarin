import { ThemeFrame } from "@/components/theme/ThemeFrame";
import { appPictures } from "@/lib/app-pictures";
import { APPS } from "@/lib/apps";
import { themeView } from "@/lib/theme-view";
import { WorkPageParts, type WorkPageProps } from "./WorkPageParts";

const madeFor = (apps: string[]) =>
  apps.includes("lumiverse") ? APPS.lumiverse : APPS.sillytavern;

export async function ThemePage(page: WorkPageProps) {
  const theme = themeView(page.work);
  const shots = page.asksAge ? [] : await appPictures(page.work.id);
  const twins = page.others
    .filter((one) => one.type === "theme")
    .map(({ apps, id, name }) => ({ app: madeFor(apps), id, name }))
    .filter((one) => one.app !== theme.app);
  const both = shots.length
    ? shots.some((one) => one.mode === "light")
    : theme.palettes.length > 1;
  return (
    <WorkPageParts
      {...page}
      facts={
        both
          ? [
              {
                label: "Modes",
                value: "Dark and light",
                to: shots.length ? "app" : "colors",
              },
            ]
          : []
      }
    >
      {(frame) => <ThemeFrame {...frame} look={{ ...theme, shots, twins }} />}
    </WorkPageParts>
  );
}
