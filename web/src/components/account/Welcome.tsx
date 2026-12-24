"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import type { AppName } from "@/lib/api/query";
import type { Account } from "@/lib/api/shapes/account";
import { useOwnAccount } from "@/lib/auth";
import type { HomeWork } from "@/lib/home-works";
import {
  AdultChoice,
  AppChoice,
  adultNote,
  useBrowseChoices,
} from "./BrowseChoices";
import { CheckEmail } from "./CheckEmail";
import { Doorway } from "./Doorway";
import { TALL } from "./fields";
import { HandleForm } from "./HandleForm";

export function Welcome({
  account: first,
  apps,
  covers,
  returnTo = "/browse",
}: {
  account: Account;
  apps: AppName[];
  covers: HomeWork[];
  returnTo?: string;
}) {
  const router = useRouter();
  const account = useOwnAccount(first);
  const choices = useBrowseChoices(apps);
  const [renaming, setRenaming] = useState(false);
  if (!account) return null;

  return (
    <Doorway
      covers={covers}
      line={
        account.discordLinked && account.emailVerified && !renaming ? (
          <>
            Your handle came from Discord.{" "}
            <Button onClick={() => setRenaming(true)} variant="link">
              Change it
            </Button>
          </>
        ) : null
      }
      title={`Welcome, @${account.handle}`}
    >
      {renaming ? <HandleForm onDone={() => setRenaming(false)} /> : null}
      <fieldset className="grid min-w-0 gap-2 border-0 p-0">
        <legend className="mb-2 text-ui font-medium text-ink">
          Which app do you use?
        </legend>
        <AppChoice choices={choices} />
        <p className="text-meta text-mute">Browse shows what works in it.</p>
      </fieldset>
      <fieldset className="grid min-w-0 gap-2 border-0 p-0">
        <legend className="mb-2 text-ui font-medium text-ink">
          Adult works
        </legend>
        <AdultChoice choices={choices} />
        <p className="text-meta text-mute">{adultNote(choices)}</p>
      </fieldset>
      {choices.failed ? (
        <p className="text-ui text-stop" role="alert">
          That wasn&rsquo;t saved. Try again.
        </p>
      ) : null}
      <Button
        className={TALL}
        onClick={() => router.push(returnTo)}
        variant="primary"
      >
        {returnTo === "/browse" ? "Start browsing" : "Continue"}
      </Button>
      {account.emailVerified ? null : (
        <div className="mt-3 grid gap-3 rounded-art bg-inset p-5 text-center">
          <p className="text-ui wrap-anywhere text-ink">
            {account.email ? (
              <>
                Open the link we sent to{" "}
                <span className="font-medium">{account.email}</span> to upload
                and link apps.
              </>
            ) : (
              "Add an email to upload and link apps."
            )}
          </p>
          <CheckEmail />
        </div>
      )}
      <p className="text-center text-meta text-mute">
        You can change these in{" "}
        <Link className="underline underline-offset-4" href="/settings">
          Settings
        </Link>
        .
      </p>
    </Doorway>
  );
}
