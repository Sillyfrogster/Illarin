"use client";

import { useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useState } from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { toast } from "@/components/ui/toast";
import {
  type AlertChannel,
  type AlertVia,
  sendAlertAddress,
  sendAlertTest,
} from "@/lib/api/staff";
import { Panel } from "./parts";

const ABOUT: Record<AlertChannel["kind"], { line: string; title: string }> = {
  reports: {
    line: "Says what was reported, why, and where. Never who sent it or what they wrote.",
    title: "When a report arrives",
  },
  trouble: {
    line: "An error repeats, a backup fails or is late, the disk is nearly full, or emails aren’t sending.",
    title: "When something breaks",
  },
};
const NAMES: Record<AlertVia, string> = { discord: "Discord", email: "Email" };

export function Alerts({ channel }: { channel: AlertChannel }) {
  const { line, title } = ABOUT[channel.kind];
  const [open, setOpen] = useState<AlertVia>();
  return (
    <Panel title={title}>
      <p className="px-4 pb-3 text-meta text-mute">{line}</p>
      {(["discord", "email"] as const).map((via) => (
        <div
          className="flex min-h-13 flex-wrap items-center gap-x-3 border-t border-rule/40 px-4 py-2 text-ui"
          key={via}
        >
          <span className="w-20 text-mute">{NAMES[via]}</span>
          {open === via ? (
            <Address
              channel={channel}
              onDone={() => setOpen(undefined)}
              via={via}
            />
          ) : (
            <Line
              channel={channel}
              onChange={() => setOpen(via)}
              title={title}
              via={via}
            />
          )}
        </div>
      ))}
    </Panel>
  );
}

function Line({
  channel,
  onChange,
  title,
  via,
}: {
  channel: AlertChannel;
  onChange: () => void;
  title: string;
  via: AlertVia;
}) {
  const [testing, setTesting] = useState(false);
  const isSet = Boolean(channel[via]);

  async function test() {
    setTesting(true);
    const { error } = await sendAlertTest(channel.kind, via);
    setTesting(false);
    if (error) toast.error(error);
    else toast.success("A test was sent.");
  }

  return (
    <>
      <span className="min-w-0 flex-1 truncate font-medium text-ink max-sm:order-last max-sm:basis-full">
        {!isSet
          ? "Not set"
          : via === "email"
            ? channel.email
            : "Connected to a channel"}
      </span>
      <span className="flex gap-3 max-sm:ml-auto">
        {" "}
        {isSet ? (
          <Button
            aria-label={`Send a test to ${NAMES[via]}: ${title}`}
            loading={testing}
            onClick={() => void test()}
            size="compact"
            variant="ghost"
          >
            Send a test
          </Button>
        ) : null}
        <Button
          aria-label={`${isSet ? "Change" : "Add"} ${NAMES[via]}: ${title}`}
          onClick={onChange}
          size="compact"
          variant="ghost"
        >
          {isSet ? "Change" : "Add"}
        </Button>
      </span>{" "}
    </>
  );
}

function Address({
  channel,
  onDone,
  via,
}: {
  channel: AlertChannel;
  onDone: () => void;
  via: AlertVia;
}) {
  const client = useQueryClient();
  const [value, setValue] = useState(via === "email" ? channel.email : "");
  const [wrong, setWrong] = useState("");
  const [busy, setBusy] = useState(false);

  async function save(address: string) {
    setBusy(true);
    const { error } = await sendAlertAddress(channel.kind, via, address);
    setBusy(false);
    if (error) return setWrong(error);
    await client.invalidateQueries({ queryKey: ["staff"] });
    onDone();
  }
  function submit(event: FormEvent) {
    event.preventDefault();
    if (!value.trim()) return setWrong("Paste an address first.");
    void save(value);
  }

  return (
    <form className="min-w-0 flex-1 basis-full py-2" onSubmit={submit}>
      <Field
        hint={
          via === "discord"
            ? "In Discord: Edit Channel, Integrations, Webhooks, Copy Webhook URL."
            : undefined
        }
        label={via === "discord" ? "Webhook address" : "Email address"}
        trouble={wrong}
      >
        <Input
          autoComplete="off"
          autoFocus
          onChange={(event) => {
            setValue(event.target.value);
            setWrong("");
          }}
          value={value}
        />
      </Field>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button loading={busy} type="submit" variant="primary">
          Save
        </Button>
        {channel[via] ? (
          <Button disabled={busy} onClick={() => void save("")}>
            Stop sending here
          </Button>
        ) : null}
        <Button onClick={onDone} variant="ghost">
          Cancel
        </Button>
      </div>
    </form>
  );
}
