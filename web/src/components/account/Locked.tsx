"use client";

import { useState } from "react";
import { SIGN_OUT_FAILURE, useSignOut } from "@/components/layout/use-sign-out";
import { Button } from "@/components/ui/button";
import type { Account, AccountLock } from "@/lib/api/shapes";
import { CONTACT_EMAIL } from "@/lib/contact";
import { CloseForm } from "./DataRows";
import { Doorway } from "./Doorway";
import { Said, TALL } from "./fields";
import { onDay } from "./on-day";

export function Locked({
  account,
  erased,
  lock,
}: {
  account: Account;
  erased?: string;
  lock: AccountLock;
}) {
  const { failed, signOut, signingOut } = useSignOut();
  const [deleting, setDeleting] = useState(false);
  return (
    <Doorway
      bare
      covers={[]}
      full={0.35}
      line={
        lock.closed
          ? `Your works and profile are hidden. On ${onDay(erased ?? "")} they’re erased.`
          : `Your works stay up. You can’t use the rest of Illarin ${lock.until ? "until then" : "until staff end this"}.`
      }
      title={
        lock.closed
          ? "Your account is closed"
          : lock.until
            ? `Your account is suspended until ${onDay(lock.until)}`
            : "Your account is suspended"
      }
    >
      {deleting ? (
        <CloseForm account={account} onCancel={() => setDeleting(false)} />
      ) : (
        <>
          <section className="border-y border-rule py-4">
            <h2 className="text-meta text-mute">What staff wrote</h2>
            <p className="mt-1 text-ui leading-relaxed [overflow-wrap:anywhere] whitespace-pre-line text-ink">
              {lock.reason}
            </p>
          </section>
          <div className="grid gap-3">
            <Said
              trouble={failed ? { error: SIGN_OUT_FAILURE } : undefined}
              wait={0}
            />
            {lock.mayCopy ? (
              <Button
                render={<a download href="/api/v1/account/copy" />}
                className={TALL}
                variant="primary"
              >
                Download your data
              </Button>
            ) : null}
            <Button className={TALL} loading={signingOut} onClick={signOut}>
              Sign out
            </Button>
            {lock.closed ? null : (
              <Button
                className={`${TALL} text-stop hover:text-stop`}
                onClick={() => setDeleting(true)}
                variant="ghost"
              >
                Delete my account
              </Button>
            )}
          </div>
        </>
      )}
      <p className="text-center text-meta text-mute">
        If this is a mistake, write to{" "}
        <a
          className="text-accent underline-offset-4 hover:underline"
          href={`mailto:${CONTACT_EMAIL}`}
        >
          {CONTACT_EMAIL}
        </a>
        .
      </p>
    </Doorway>
  );
}
