"use client";

import { Eye, EyeOff } from "lucide-react";
import { type CSSProperties, useRef, useState } from "react";
import { ImageZoom } from "@/components/ui/image-zoom";
import { glide } from "@/components/work-page/glide";
import { usePage } from "@/components/work-page/page-context";
import { Section } from "@/components/work-page/Section";
import type { AppPicture } from "@/lib/app-pictures";
import { cn, focusRing } from "@/lib/cn";
import { useTheme } from "./theme-context";

const SCREENS: Record<string, string> = { chat: "Chat", home: "Home page" };
const MODES = { dark: "Dark", light: "Light" };

export const shotPart = (shot: AppPicture) => `shot-${shot.id}`;

const nameOf = (shot: AppPicture, both: boolean) =>
  `${SCREENS[shot.screen]} on a ${shot.device}${both ? `, ${shot.mode}` : ""}`;

const hasBoth = (shots: AppPicture[]) =>
  new Set(shots.map((one) => one.mode)).size > 1;

const load = (shots: AppPicture[]) =>
  Promise.all(
    shots.map((shot) => {
      const image = new Image();
      image.src = shot.url;
      return image.decode().catch(() => {});
    }),
  );

export function Screens() {
  const { theme, view } = usePage();
  const { app, light, shots } = useTheme();
  const kept = shots.filter((one) => !theme.hidden.includes(shotPart(one)));
  const [wanted, setWanted] = useState({
    screen: "chat",
    mode: light ? "light" : "dark",
  });
  const latest = useRef(0);

  const first =
    kept.find(
      (one) => one.screen === wanted.screen && one.mode === wanted.mode,
    ) ??
    kept.find((one) => one.screen === wanted.screen) ??
    kept[0];
  if (!first) return null;
  const { mode, screen } = first;
  const showing = (next: Partial<typeof wanted>) => {
    const at = { screen, mode, ...next };
    return kept.filter(
      (one) => one.screen === at.screen && one.mode === at.mode,
    );
  };
  const screens = [...new Set(kept.map((one) => one.screen))];
  const modes = [
    ...new Set(
      kept.filter((one) => one.screen === screen).map((one) => one.mode),
    ),
  ];

  async function show(next: Partial<typeof wanted>, button: HTMLElement) {
    latest.current += 1;
    const mine = latest.current;
    await load(showing(next));
    if (mine !== latest.current) return;
    const box = button.getBoundingClientRect();
    glide("paint", () => setWanted({ screen, mode, ...next }), {
      x: box.left + box.width / 2,
      y: box.top + box.height / 2,
    });
  }

  return (
    <Section
      action={
        <div className="-mx-3 flex flex-wrap items-center gap-x-6">
          <Tabs
            all={screens.map((value) => ({ label: SCREENS[value], value }))}
            here={screen}
            label="Screen"
            onHover={(value) => load(showing({ screen: value }))}
            onPick={(value, button) => show({ screen: value }, button)}
          />
          <Tabs
            all={modes.map((value) => ({ label: MODES[value], value }))}
            here={mode}
            label="Brightness"
            onHover={(value) => load(showing({ mode: value }))}
            onPick={(value, button) => show({ mode: value }, button)}
          />
        </div>
      }
      id="app"
      title={`In ${app}`}
    >
      <section
        aria-label={`${view.name} in ${app}`}
        className="screens bleed"
        // biome-ignore lint/a11y/noNoninteractiveTabindex: A row that scrolls has to take the arrow keys.
        tabIndex={0}
      >
        {showing({}).map((one) => (
          <Shot both={hasBoth(shots)} key={one.device} shot={one} />
        ))}
      </section>
      <p className="mt-4 text-ui text-mute">
        Taken by Illarin with a sample chat. The characters are not included.
      </p>
    </Section>
  );
}

function Shot({ both, shot }: { both: boolean; shot: AppPicture }) {
  const alt = nameOf(shot, both);
  return (
    <div
      className="screen"
      data-device={shot.device}
      style={{ "--ratio": shot.width / shot.height } as CSSProperties}
    >
      <ImageZoom
        alt={alt}
        className="size-full overflow-hidden rounded-[inherit] bg-media [&_[data-rmiz-content]]:size-full [&_[data-rmiz]]:size-full"
        detailSrc={shot.url}
        plain
      >
        {/* biome-ignore lint/performance/noImgElement: These pictures are already sized for the page. */}
        <img
          alt={alt}
          className="block size-full object-cover"
          src={shot.url}
        />
      </ImageZoom>
    </div>
  );
}

function Tabs<Value extends string>({
  all,
  here,
  label,
  onHover,
  onPick,
}: {
  all: { label: string; value: Value }[];
  here: string;
  label: string;
  onHover: (value: Value) => void;
  onPick: (value: Value, button: HTMLElement) => void;
}) {
  if (all.length < 2) return null;
  return (
    <fieldset aria-label={label} className="m-0 flex border-0 p-0">
      {all.map((one) => (
        <button
          aria-pressed={one.value === here}
          className={cn(
            "relative h-11 cursor-pointer rounded-chip px-3 text-ui font-medium text-mute after:absolute after:inset-x-3 after:bottom-1.5 after:h-0.5 after:rounded-full hover:text-ink aria-pressed:text-ink aria-pressed:after:bg-accent",
            focusRing,
          )}
          key={one.value}
          onClick={(event) => {
            if (one.value !== here) onPick(one.value, event.currentTarget);
          }}
          onPointerEnter={() => onHover(one.value)}
          type="button"
        >
          {one.label}
        </button>
      ))}
    </fieldset>
  );
}

export function ShotChoices() {
  const { change, theme } = usePage();
  const { shots } = useTheme();
  const both = hasBoth(shots);
  return (
    <>
      <p className="text-ui text-mute">
        Click a picture to hide it or bring it back.
      </p>
      <ul className="m-0 grid list-none grid-cols-2 gap-x-3 gap-y-4 p-0">
        {shots.map((one) => {
          const id = shotPart(one);
          const off = theme.hidden.includes(id);
          const Icon = off ? EyeOff : Eye;
          return (
            <li key={id}>
              <button
                aria-label={nameOf(one, both)}
                aria-pressed={!off}
                className={cn(
                  "group/shot block w-full cursor-pointer rounded-(--radius-control) text-left",
                  focusRing,
                )}
                onClick={() =>
                  change({
                    hidden: off
                      ? theme.hidden.filter((other) => other !== id)
                      : [...theme.hidden, id],
                  })
                }
                type="button"
              >
                {/* biome-ignore lint/performance/noImgElement: These pictures are already sized for the page. */}
                <img
                  alt=""
                  className={cn(
                    "block aspect-16/10 w-full rounded-(--radius-control) bg-fill object-cover object-top ring-1 ring-ink/15 group-hover/shot:ring-2 group-hover/shot:ring-ink/50",
                    off && "opacity-30",
                  )}
                  src={one.thumb}
                />
                <span
                  className={cn(
                    "mt-2 flex items-center gap-2 text-ui font-medium",
                    off ? "text-mute" : "text-ink/85",
                  )}
                >
                  <Icon aria-hidden="true" className="size-4 shrink-0" />
                  {SCREENS[one.screen]}
                  {both ? `, ${one.mode}` : ""}
                </span>
                <span className="block pl-6 text-meta text-mute first-letter:uppercase">
                  {one.device}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </>
  );
}
