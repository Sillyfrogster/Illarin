"use client";

import { type ReactNode, useState } from "react";
import { SIGN_OUT_FAILURE, useSignOut } from "@/components/layout/use-sign-out";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/lib/auth";
import { Doorway } from "./Doorway";
import { Said, TALL } from "./fields";
import { Locked } from "./Locked";
import { onDay } from "./on-day";
import { ask, type Trouble } from "./request";

// UnlessClosing replaces every page while the account is suspended, closed or being deleted
export function UnlessClosing({ children }: { children: ReactNode }) {
  const { account, closesAt, lock } = useAuth();
  if (account && lock && (lock.closed || !closesAt))
    return <Locked account={account} erased={closesAt} lock={lock} />;
  return closesAt ? <Closing on={closesAt} /> : children;
}

function Closing({ on }: { on: string }) {
  const { account } = useAuth();
  const { failed, signOut, signingOut } = useSignOut();
  const [pending, setPending] = useState(false);
  const [trouble, setTrouble] = useState<Trouble>();

  async function keep() {
    setPending(true);
    const answer = await ask("DELETE", "/v1/account/closing");
    if (!answer.trouble) return window.location.reload();
    setTrouble(answer.trouble);
    setPending(false);
  }

  return (
    <Doorway
      bare
      covers={[]}
      full={pending ? 1 : 0.35}
      line="Your works and profile are hidden until then. Keep the account and they come back."
      mood={pending ? "carry" : "rest"}
      title={`@${account?.handle} will be deleted on ${onDay(on)}`}
    >
      <Said trouble={failed ? { error: SIGN_OUT_FAILURE } : trouble} wait={0} />
      <Button
        className={TALL}
        loading={pending}
        onClick={() => void keep()}
        variant="primary"
      >
        Keep my account
      </Button>
      <Button className={TALL} loading={signingOut} onClick={signOut}>
        Sign out
      </Button>
    </Doorway>
  );
}
