"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import type { Account } from "@/lib/api/shapes/account";
import { useAuth } from "@/lib/auth";
import type { HomeWork } from "@/lib/home-works";
import { CheckEmail } from "./CheckEmail";
import { Doorway } from "./Doorway";
import { TALL } from "./fields";
import { ask } from "./request";

export function VerifyEmail({
  covers,
  returnTo = "/browse",
  token,
}: {
  covers: HomeWork[];
  returnTo?: string;
  token?: string;
}) {
  const { account, refresh } = useAuth();
  const started = useRef(false);
  const [verified, setVerified] = useState("");
  const [refused, setRefused] = useState("");

  useEffect(() => {
    if (!token || started.current) return;
    started.current = true;
    void ask<Account>("POST", "/v1/auth/verify-email", { token }).then(
      async (answer) => {
        if (answer.trouble)
          return setRefused(answer.trouble.error ?? "This link didn't work.");
        setVerified(answer.data.email ?? "");
        await refresh();
      },
    );
  }, [refresh, token]);

  const next = (
    <Button asChild className={TALL} variant="primary">
      <Link href={returnTo}>Continue</Link>
    </Button>
  );

  if (verified || (!token && account?.emailVerified))
    return (
      <Doorway
        covers={covers}
        line={verified || account?.email}
        title="Your email is verified"
      >
        {account === null ? (
          <Button asChild className={TALL} variant="primary">
            <Link href="/sign-in">Sign in</Link>
          </Button>
        ) : (
          next
        )}
      </Doorway>
    );

  if (token && !refused)
    return (
      <Doorway
        covers={covers}
        full={0}
        mood="carry"
        title="Checking your link"
      />
    );

  if (account === null)
    return (
      <Doorway
        bare
        covers={covers}
        line={refused || undefined}
        mood="shut"
        title={refused ? "Your email wasn't verified" : "Verify your email"}
      >
        <Button asChild className={TALL} variant="primary">
          <Link
            href={`/sign-in?returnTo=${encodeURIComponent("/verify-email")}`}
          >
            Sign in to get a new link
          </Link>
        </Button>
      </Doorway>
    );

  return (
    <Doorway
      covers={covers}
      full={0}
      line={
        account?.emailVerified ? (
          refused
        ) : (
          <>
            {refused ? <span className="block">{refused}</span> : null}
            {account?.email
              ? `Open the link we sent to ${account.email}.`
              : account
                ? "We'll send you a link to open."
                : null}
          </>
        )
      }
      title={refused ? "Your email wasn't verified" : "Check your email"}
    >
      {account?.emailVerified ? next : account ? <CheckEmail /> : null}
    </Doorway>
  );
}
