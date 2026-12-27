"use client";

import { type FormEvent, useState } from "react";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import type { Account } from "@/lib/api/shapes/account";
import { SUPPORT_PAGE } from "@/lib/support";
import { PasswordInput, Said, useWait } from "./fields";
import { onDay } from "./on-day";
import { ask, type Trouble } from "./request";
import { RowAction, SettingsRow } from "./SettingsRow";

const DAYS = 30;

export function DataRows({ account }: { account: Account }) {
  const [closing, setClosing] = useState(false);
  const staff = account.role !== "user";
  return (
    <>
      <SettingsRow
        action={
          <Button
            render={
              <a
                aria-label="Download a copy of your data"
                download
                href="/api/v1/account/copy"
              />
            }
            className="text-ink"
            variant="ghost"
          >
            Download
          </Button>
        }
        label="Your copy"
        note="Your account, profile, follows and works, drafts and private prompts included."
        value="Everything you have here, in one zip"
      />
      <SettingsRow
        action={
          staff ? null : (
            <RowAction
              about="Your account"
              className="text-stop hover:text-stop"
              onClick={() => setClosing(true)}
            >
              Delete
            </RowAction>
          )
        }
        label="Your account"
        note={
          staff
            ? "Ask for your role to be removed first."
            : `You have ${DAYS} days to change your mind.`
        }
        open={closing}
        value={
          staff ? "Staff accounts can't be deleted here" : "Delete it for good"
        }
      >
        <CloseForm account={account} onCancel={() => setClosing(false)} />
      </SettingsRow>
    </>
  );
}

export function CloseForm({
  account,
  onCancel,
}: {
  account: Account;
  onCancel: () => void;
}) {
  const [pending, setPending] = useState(false);
  const [trouble, setTrouble] = useState<Trouble>();
  const wait = useWait(trouble);
  const on = new Date(Date.now() + DAYS * 86_400_000);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const password = new FormData(event.currentTarget).get("password");
    setPending(true);
    const answer = await ask("POST", "/v1/account/closing", {
      ...(account.hasPassword ? { password: String(password ?? "") } : {}),
    });
    if (!answer.trouble) return window.location.assign("/sign-in?closed");
    setTrouble(answer.trouble);
    setPending(false);
  }

  return (
    <form className="grid gap-4" noValidate onSubmit={submit}>
      <ul className="grid list-disc gap-1.5 pl-5 text-ui text-ink">
        <li>
          Your works and profile are hidden now, and you&rsquo;re signed out.
        </li>
        <li>Sign in before {onDay(on)} to get everything back.</li>
        <li>
          After that they&rsquo;re gone, and nobody can use @{account.handle}{" "}
          again.
        </li>
        {SUPPORT_PAGE ? (
          <li>If you support Illarin on Patreon, cancel it there too.</li>
        ) : null}
      </ul>
      {account.hasPassword ? (
        <Field
          label="Your password"
          trouble={trouble?.field ? trouble.error : undefined}
        >
          <PasswordInput autoComplete="current-password" name="password" />
        </Field>
      ) : null}
      <Said trouble={trouble} wait={wait} />
      <div className="flex flex-wrap gap-2">
        <Button
          disabled={wait > 0}
          loading={pending}
          type="submit"
          variant="stop"
        >
          Delete my account
        </Button>
        <Button onClick={onCancel} variant="ghost">
          Cancel
        </Button>
      </div>
    </form>
  );
}
