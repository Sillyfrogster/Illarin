"use client";

import { ArrowRight } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { CheckboxRow } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Segmented } from "@/components/ui/segmented";
import { toast } from "@/components/ui/toast";
import {
  cancelPostSchedule,
  keepPostVersion,
  publishPost,
  replacePostSchedule,
  schedulePost,
} from "@/lib/api/posts";
import type { BlogCategory, Post } from "@/lib/api/query";
import type { Answer } from "@/lib/api/request";
import { nearMoment } from "@/lib/dates";
import { waitingSchedule } from "@/lib/post-standing";
import { missingFrom } from "@/lib/post-writing";
import {
  atLeastAnHourAhead,
  howSoon,
  localParts,
  toInstant,
  zoneLabel,
} from "@/lib/schedule-time";
import { PostSettings, SharedLink } from "./PostSettings";
import { focusOn } from "./PostTopEditor";
import type { Writing } from "./use-draft";

type When = "now" | "later";

export function PublishDialog({
  admin,
  categories,
  onClose,
  post,
  settingsOnly,
  writing,
}: {
  admin: boolean;
  categories: BlogCategory[];
  onClose: () => void;
  settingsOnly: boolean;
  post: Post;
  writing: Writing;
}) {
  const { draft, flush, take, version } = writing;
  const waiting = waitingSchedule(post);
  const first = !post.publishedAt;
  const [when, setWhen] = useState<When>(waiting ? "later" : "now");
  const [parts, setParts] = useState(() =>
    waiting ? localParts(waiting.at) : atLeastAnHourAhead(),
  );
  const [tell, setTell] = useState(waiting?.tellEveryone ?? false);
  const [busy, setBusy] = useState("");
  const [trouble, setTrouble] = useState("");
  const missing = draft ? missingFrom(draft) : [];
  const at = toInstant(parts.date, parts.time);
  const soon = at ? howSoon(at) : "";

  async function run(name: string, send: () => Promise<Answer<Post>>) {
    setBusy(name);
    setTrouble("");
    if (!(await flush())) {
      setBusy("");
      setTrouble("Your last changes aren’t saved yet. Try again.");
      return;
    }
    const { error, value } = await send();
    setBusy("");
    if (!value) return setTrouble(error ?? "That didn’t work. Try again.");
    take(value);
    onClose();
    return value;
  }

  async function commit() {
    if (when === "now") {
      const done = await run("commit", () =>
        publishPost(post.id, version(), first && tell),
      );
      if (done)
        toast.success(first ? "Your post is live." : "Your changes are live.");
      return;
    }
    const done = await run("commit", async () => {
      if (!waiting) return schedulePost(post.id, version(), at, first && tell);
      const kept = await keepPostVersion(post.id, version());
      if (!kept.value) return { error: kept.error };
      return replacePostSchedule(post.id, kept.value.id, at, first && tell);
    });
    if (done) toast.success(`Goes live ${nearMoment(at)}.`);
  }

  return (
    <Dialog onOpenChange={(open) => !open && !busy && onClose()} open>
      <DialogContent className="max-w-[58rem] overflow-y-auto p-6 md:p-8">
        <DialogTitle className="pr-10 text-title font-semibold tracking-[-0.025em]">
          {settingsOnly
            ? "Kind, address and link"
            : waiting
              ? "Scheduled"
              : first
                ? "Publish"
                : "Publish your changes"}
        </DialogTitle>
        <div className="mt-6 grid items-start gap-x-10 gap-y-7 md:grid-cols-2">
          <SharedLink post={post} writing={writing} />
          <div className="grid min-w-0 gap-5">
            <PostSettings
              admin={admin}
              categories={categories}
              post={post}
              writing={writing}
            />
            {settingsOnly ? (
              <Button className="justify-self-end" onClick={onClose}>
                Done
              </Button>
            ) : missing.length ? (
              <section>
                <h3 className="text-ui font-medium text-ink">Still missing</h3>
                <ul className="mt-2 mb-0 grid list-none gap-1.5 p-0">
                  {missing.map((one) => (
                    <li key={one.field}>
                      <Button
                        className="h-auto min-h-control w-full justify-between py-2 text-left whitespace-normal"
                        onClick={() => {
                          onClose();
                          setTimeout(() => focusOn(one.field), 60);
                        }}
                      >
                        {one.words}
                        <ArrowRight aria-hidden="true" />
                      </Button>
                    </li>
                  ))}
                </ul>
              </section>
            ) : (
              <div>
                <Segmented
                  aria-label="When"
                  className="flex w-full"
                  onValueChange={setWhen}
                  options={[
                    { label: "Now", value: "now" },
                    { label: "Later", value: "later" },
                  ]}
                  value={when}
                />
                {when === "later" ? (
                  <div className="mt-4">
                    <div className="grid grid-cols-[3fr_2fr] gap-3">
                      <Field label="Day">
                        <Input
                          min={localParts(new Date().toISOString()).date}
                          onChange={(event) =>
                            setParts({ ...parts, date: event.target.value })
                          }
                          type="date"
                          value={parts.date}
                        />
                      </Field>
                      <Field label="Time">
                        <Input
                          onChange={(event) =>
                            setParts({ ...parts, time: event.target.value })
                          }
                          type="time"
                          value={parts.time}
                        />
                      </Field>
                    </div>
                    <p className="mt-2 text-meta text-mute">
                      {soon
                        ? `That’s ${soon}, by the clock in ${zoneLabel().replace(/_/g, " ")}.`
                        : "Choose a time that hasn’t passed."}
                    </p>
                  </div>
                ) : null}
                {first ? (
                  <CheckboxRow
                    checked={tell}
                    className="mt-4"
                    hint="One message in the bell for each account. People can turn these off."
                    label="Tell everyone about it"
                    onCheckedChange={setTell}
                  />
                ) : null}
                {trouble ? (
                  <p className="mt-4 text-ui text-stop" role="alert">
                    {trouble}
                  </p>
                ) : null}
                <div className="mt-6 flex flex-wrap justify-end gap-2.5">
                  {waiting ? (
                    <Button
                      className="mr-auto"
                      disabled={Boolean(busy)}
                      loading={busy === "cancel"}
                      onClick={async () => {
                        if (
                          await run("cancel", () => cancelPostSchedule(post.id))
                        )
                          toast("The post won’t go live on its own now.");
                      }}
                      variant="ghost"
                    >
                      Don’t publish it
                    </Button>
                  ) : null}
                  <Button
                    disabled={Boolean(busy) || (when === "later" && !soon)}
                    loading={busy === "commit"}
                    onClick={() => void commit()}
                    variant="primary"
                  >
                    {when === "now"
                      ? first
                        ? "Publish"
                        : "Publish changes"
                      : waiting
                        ? "Save"
                        : "Schedule"}
                  </Button>
                </div>
              </div>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
