"use client";

import { Globe, Link2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { CoverWings } from "@/components/brand/CoverWings";
import { carry, coverPicture, shownCover } from "@/components/brand/carry";
import { Wings } from "@/components/brand/Wings";
import { ChangeList } from "@/components/changes/ChangeList";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { InputCopy } from "@/components/ui/input-copy";
import { Segmented } from "@/components/ui/segmented";
import { Switch } from "@/components/ui/switch";
import { FIELD } from "@/components/work-page/Customize";
import { readDiscordChannel } from "@/lib/api/integrations";
import {
  compareDraftedChanges,
  publishWork,
  publishWorkVersion,
  type ReadinessItem,
  type VersionChangeGroup,
  type WorkDetail,
} from "@/lib/api/query";
import { cn, focusRing } from "@/lib/cn";
import { useDraftedChanges } from "@/lib/drafted-changes";
import { TYPE_LABELS } from "@/lib/work-types";
import { workHref } from "@/lib/work-url";
import { useOwner } from "./owner-context";

const SUMMARY_LIMIT = 200;
const NOTE_LIMIT = 4000;
const PLACES = {
  listed: { Icon: Globe, label: "Public", line: "In Browse and your profile" },
  unlisted: { Icon: Link2, label: "Unlisted", line: "Only with the link" },
} as const;
type Place = keyof typeof PLACES;

// the first line heads the version, and the rest is kept as its notes
function noteParts(note: string) {
  const [first, ...rest] = note.trim().split("\n");
  return first.length > SUMMARY_LIMIT
    ? { summary: "", notes: note.trim() }
    : { summary: first.trim(), notes: rest.join("\n").trim() };
}

export function PublishStep({
  onClose,
  work,
}: {
  onClose: () => void;
  work: WorkDetail;
}) {
  const candidate = useDraftedChanges();
  const { settle, words, write } = useOwner();
  const first = work.lifecycle === "draft";
  const kind = TYPE_LABELS[work.type].toLowerCase();
  const next = (work.latestVersion?.number ?? 0) + 1;
  const [place, setPlace] = useState<Place>(work.visibility);
  const [groups, setGroups] = useState<VersionChangeGroup[]>([]);
  const [note, setNote] = useState("");
  const [label, setLabel] = useState("");
  const [tell, setTell] = useState(true);
  const [channel, setChannel] = useState(false);
  const [discord, setDiscord] = useState(true);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [trouble, setTrouble] = useState("");
  const [picture] = useState(coverPicture);
  const wings = useRef<HTMLDivElement>(null);
  const [missing, setMissing] = useState<ReadinessItem[]>(
    (work.readiness ?? []).filter(
      (item) => !item.met && item.id !== "adult_content",
    ),
  );

  useEffect(() => {
    const controller = new AbortController();
    void readDiscordChannel("account", controller.signal).then((answer) => {
      if (!controller.signal.aborted)
        setChannel(Boolean(answer.value?.connected));
    });
    if (!first)
      void compareDraftedChanges(candidate, work.id).then(setGroups, () => {});
    return () => controller.abort();
  }, [candidate, first, work.id]);

  const shown = first ? place : work.visibility;
  const post = channel && discord && shown === "listed";

  async function publish() {
    setBusy(true);
    setTrouble("");
    const answer = (await settle())
      ? first
        ? await publishWork(candidate, work.id, {
            discord: post,
            visibility: place,
          })
        : await publishWorkVersion(candidate, work.id, {
            ...noteParts(note),
            discord: post,
            notify: tell,
            versionLabel: label.trim(),
          })
      : {
          published: false as const,
          error: "Your last change could not be saved. Try again.",
          readiness: undefined,
        };
    setBusy(false);
    if (answer.published) return setDone(true);
    setTrouble(answer.error);
    setMissing(answer.readiness?.filter((item) => !item.met) ?? []);
  }

  // the butterfly takes the cover back to the page behind, where the work now is
  function finish() {
    const from = wings.current?.getBoundingClientRect();
    const cover = shownCover();
    onClose();
    if (from && picture)
      carry({
        from,
        onLand: () =>
          cover?.animate(
            [
              { filter: "none", scale: 1 },
              { filter: "brightness(1.25)", offset: 0.3, scale: 1.025 },
              { filter: "none", scale: 1 },
            ],
            { duration: 560, easing: "cubic-bezier(0.22, 1, 0.36, 1)" },
          ),
        picture,
        to: cover?.getBoundingClientRect(),
      });
  }

  const title = first ? `Publish this ${kind}` : `Publish version ${next}`;
  const address = `${location.origin}${workHref(work.id, words.name)}`;
  return (
    <Dialog
      onOpenChange={(open) => {
        if (!open && !busy) (done ? finish : onClose)();
      }}
      open
    >
      <DialogContent className="max-w-lg">
        {done ? (
          <div className="grid justify-items-center gap-6 px-6 pt-12 pb-8 text-center sm:px-10">
            {picture ? (
              <CoverWings className="w-60" picture={picture} ref={wings} />
            ) : (
              <Wings className="size-20 text-accent" motion="open" />
            )}
            <DialogTitle className="text-title font-semibold text-balance">
              {first
                ? `${words.name} is published`
                : `Version ${next} is ${work.takedown ? "saved" : "out"}`}
            </DialogTitle>
            {work.takedown ? (
              <p className="text-ui text-mute">
                Now you can ask staff to look again.
              </p>
            ) : (
              <InputCopy className="w-full" value={address} />
            )}
            <Button className="w-full" onClick={finish} variant="primary">
              Done
            </Button>
          </div>
        ) : (
          <>
            <DialogTitle className="px-6 pt-6 pr-14 text-title font-semibold sm:px-8 sm:pt-8">
              {title}
            </DialogTitle>
            <div className="grid min-h-0 grid-cols-1 gap-6 overflow-y-auto px-6 py-6 sm:px-8">
              {missing.length ? (
                <ul className="m-0 grid list-none gap-3 p-0">
                  {missing.map((item) => (
                    <li className="text-ui text-stop" key={item.id}>
                      {item.detail}
                    </li>
                  ))}
                </ul>
              ) : null}
              {first ? (
                <>
                  <div className="grid grid-cols-2 gap-3">
                    {(Object.keys(PLACES) as Place[]).map((one) => {
                      const { Icon, label: name, line } = PLACES[one];
                      return (
                        <button
                          aria-pressed={place === one}
                          className={cn(
                            "grid cursor-pointer gap-1 rounded-(--radius-control) bg-fill p-4 text-left hover:bg-fill-hover aria-pressed:ring-2 aria-pressed:ring-accent",
                            focusRing,
                          )}
                          key={one}
                          onClick={() => setPlace(one)}
                          type="button"
                        >
                          <Icon
                            aria-hidden="true"
                            className={cn(
                              "mb-2 size-5",
                              place === one ? "text-accent" : "text-mute",
                            )}
                          />
                          <span className="text-ui font-semibold text-ink">
                            {name}
                          </span>
                          <span className="text-meta text-mute">{line}</span>
                        </button>
                      );
                    })}
                  </div>
                  {work.isNsfw === null ? (
                    <div className="flex items-center justify-between gap-4">
                      <p className="text-ui font-semibold" id="adult">
                        Adult content
                      </p>
                      <Segmented
                        aria-labelledby="adult"
                        onValueChange={(answer) =>
                          write({ isNsfw: answer === "yes" })
                        }
                        options={[
                          { value: "no", label: "No" },
                          { value: "yes", label: "Yes" },
                        ]}
                        value={
                          words.isNsfw === null
                            ? null
                            : words.isNsfw
                              ? "yes"
                              : "no"
                        }
                      />
                    </div>
                  ) : null}
                </>
              ) : (
                <>
                  <div className="grid gap-3">
                    <label
                      className="flex justify-between text-ui font-semibold"
                      htmlFor="note"
                    >
                      What changed
                      <span className="font-normal text-mute">Optional</span>
                    </label>
                    <textarea
                      className={cn(
                        FIELD,
                        "max-h-60 min-h-20 field-sizing-content",
                      )}
                      id="note"
                      maxLength={NOTE_LIMIT}
                      onChange={(event) => setNote(event.target.value)}
                      value={note}
                    />
                  </div>
                  <div className="flex items-center justify-between gap-4">
                    <label className="text-ui font-semibold" htmlFor="label">
                      Your own version name{" "}
                      <span className="font-normal text-mute">Optional</span>
                    </label>
                    <input
                      autoComplete="off"
                      className={cn(FIELD, "w-28")}
                      id="label"
                      maxLength={60}
                      onChange={(event) => setLabel(event.target.value)}
                      placeholder="2.1"
                      value={label}
                    />
                  </div>
                  {groups.length ? (
                    <details className="group/changes">
                      <summary
                        className={cn(
                          "w-fit cursor-pointer rounded-chip text-ui font-semibold text-accent hover:underline",
                          focusRing,
                        )}
                      >
                        See every change
                      </summary>
                      <div className="pt-4">
                        <ChangeList groups={groups} />
                      </div>
                    </details>
                  ) : null}
                </>
              )}
              {!work.takedown && (!first || (channel && shown === "listed")) ? (
                <div className="grid">
                  {first ? null : (
                    <Switch
                      checked={tell}
                      label="Tell followers"
                      onCheckedChange={setTell}
                    />
                  )}
                  {channel && shown === "listed" ? (
                    <Switch
                      checked={discord}
                      label="Post in your Discord channel"
                      onCheckedChange={setDiscord}
                    />
                  ) : null}
                </div>
              ) : null}
              {trouble ? (
                <p className="text-ui text-stop" role="alert">
                  {trouble}
                </p>
              ) : null}
            </div>
            <div className="px-6 pb-6 sm:px-8 sm:pb-8">
              <Button
                className="w-full font-semibold"
                disabled={
                  (first && words.isNsfw === null) || missing.length > 0
                }
                loading={busy}
                onClick={() => void publish()}
                variant="primary"
              >
                {first ? "Publish" : title}
              </Button>
              {first && words.isNsfw === null ? (
                <p className="mt-3 text-center text-meta text-mute">
                  Answer whether it has adult content first
                </p>
              ) : null}
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
