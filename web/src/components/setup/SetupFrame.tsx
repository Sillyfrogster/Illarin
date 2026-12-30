"use client";

import { PenLine } from "lucide-react";
import type { ReactNode } from "react";
import { shellClasses } from "@/components/layout/Shell";
import { TakedownNotice } from "@/components/takedown/TakedownNotice";
import { Button } from "@/components/ui/button";
import { RichText } from "@/components/ui/RichText";
import { Fold } from "@/components/work-page/Section";
import { cn } from "@/lib/cn";
import {
  LEAST_WORKS,
  MOST_WORKS,
  SETUP_NAME,
  type ShownSetup,
  setupName,
} from "@/lib/setups";
import { isFrozen } from "@/lib/takedown";
import { EditWorks } from "./EditWorks";
import { FindWork } from "./FindWork";
import { LinkDialog, SendAll, SendAllLine, TurnOn } from "./Get";
import { PublishSetup } from "./PublishSetup";
import { SetupMenu } from "./SetupMenu";
import { SetupWings } from "./SetupWings";
import { picked, placeLine, SetupProvider, useSetup } from "./setup-context";
import { Works } from "./Works";
import { WriteWords } from "./WriteWords";
import "./setup.css";

const NOTE_SHOWN = 220;

export function SetupFrame({
  creator,
  opened,
  setup,
}: {
  creator: ReactNode;
  opened: boolean;
  setup: ShownSetup;
}) {
  return (
    <SetupProvider initial={setup} opened={opened}>
      <Page creator={creator} />
    </SetupProvider>
  );
}

function Page({ creator }: { creator: ReactNode }) {
  const { editing, setup } = useSetup();
  return (
    <div className={cn(shellClasses, "setup")}>
      <aside className="setup-panel">
        <SetupWings
          motion="open"
          works={setup.items.flatMap((one) => one.shown ?? [])}
        />
        <div className="mt-6 grid gap-4">
          {editing ? (
            <EditTop />
          ) : (
            <>
              <h1 className="setup-name text-ink">{setupName(setup.name)}</h1>
              {creator}
              {setup.note.trim() ? (
                <Fold height={NOTE_SHOWN}>
                  <RichText
                    className="text-ui leading-relaxed text-ink/85"
                    text={setup.note}
                    belowHeading={1}
                  />
                </Fold>
              ) : null}
              <div className="mt-1 grid gap-3">
                <Actions />
              </div>
            </>
          )}
        </div>
      </aside>
      <div className="setup-works">
        {editing ? (
          <Editing />
        ) : (
          <>
            <h2 className="sr-only">Works</h2>
            <Works />
            <TurnOn />
          </>
        )}
      </div>
      {editing ? <EditBar /> : null}
      <LinkDialog />
    </div>
  );
}

function Editing() {
  const { setup, write } = useSetup();
  return (
    <>
      <EditWorks />
      <div
        className={cn(
          "pb-24",
          setup.items.length && "border-t border-rule pt-10",
        )}
      >
        {setup.items.length < MOST_WORKS ? (
          <FindWork
            label="Add a work"
            maker={setup.maker}
            onPick={(work) =>
              write({
                items: [...setup.items, picked(work)],
              })
            }
            taken={setup.items.map((one) => one.work ?? "")}
          />
        ) : (
          <p className="text-ui text-mute">
            A setup holds up to {MOST_WORKS} works.
          </p>
        )}
      </div>
    </>
  );
}

function Actions() {
  const { edit, setup } = useSetup();
  if (setup.takedown)
    return (
      <>
        <TakedownNotice
          subject={{ ...setup, type: "setup" }}
          waiting={setup.waiting}
        />
        {setup.isOwner && !isFrozen(setup) ? (
          <div className="flex items-center gap-2">
            <Button className="flex-1" onClick={() => edit(true)}>
              <PenLine aria-hidden="true" /> Edit
            </Button>
            <PublishSetup shown={setup.waiting} />
            {setup.waiting ? <SetupMenu /> : null}
          </div>
        ) : null}
      </>
    );
  if (!setup.isOwner)
    return (
      <>
        <div className="flex flex-wrap items-center gap-2">
          <SendAll />
          <SetupMenu />
        </div>
        <SendAllLine />
      </>
    );
  const pending = setup.place === "draft" || setup.waiting;
  return (
    <>
      <PublishSetup shown={setup.place === "draft"} />
      {setup.place === "draft" ? null : <SendAll />}
      <div className="flex items-center gap-2">
        <Button className="flex-1" onClick={() => edit(true)}>
          <PenLine aria-hidden="true" /> Edit
        </Button>
        <SetupMenu />
      </div>
      {setup.place === "draft" ? null : <SendAllLine />}
      {pending ? (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          {setup.waiting ? <PublishSetup shown small /> : null}
          <p className="text-ui text-mute">{placeLine[setup.place]}</p>
        </div>
      ) : null}
    </>
  );
}

function EditTop() {
  const { setup, write } = useSetup();
  return (
    <>
      <textarea
        aria-label="Name"
        // biome-ignore lint/a11y/noAutofocus: a new setup starts with its name
        autoFocus={!setup.name}
        className="setup-name field-sizing-content w-full resize-none rounded-control bg-transparent text-ink outline-2 outline-offset-8 outline-transparent placeholder:text-mute hover:outline-accent/40 focus:outline-accent"
        maxLength={SETUP_NAME}
        onChange={(event) =>
          write({ name: event.target.value.replace(/\s*\n\s*/g, " ") })
        }
        placeholder="Name this setup"
        rows={1}
        value={setup.name}
      />
      <WriteWords
        label="About this setup"
        onText={(note) => write({ note })}
        placeholder="The model and settings you use"
        value={setup.note}
      />
    </>
  );
}

function EditBar() {
  const { edit, saving, setup } = useSetup();
  const short = LEAST_WORKS - setup.items.length;
  const pending = setup.place === "draft" || setup.waiting;
  return (
    <div className="fixed inset-x-0 bottom-0 z-60 border-t border-rule bg-field">
      <div
        className={cn(
          shellClasses,
          "flex min-h-16 items-center gap-x-4 py-2.5",
        )}
      >
        <p aria-live="polite" className="min-w-0 flex-1 text-ui text-mute">
          {saving
            ? "Saving"
            : short > 0
              ? `Add ${short === 1 ? "one more work" : `${short} works`} to publish`
              : !setup.name.trim()
                ? "Give it a name to publish"
                : pending
                  ? placeLine[setup.place]
                  : "Everything is published"}
        </p>
        <Button onClick={() => edit(false)} variant="ghost">
          Done
        </Button>
        <PublishSetup shown={pending} />
      </div>
    </div>
  );
}
