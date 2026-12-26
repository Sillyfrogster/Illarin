"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/lib/auth";
import { Doorway } from "./Doorway";
import { Said, TALL } from "./fields";
import { ask, type Trouble } from "./request";

export function useAccountAge() {
  const { refresh } = useAuth();
  const [pending, setPending] = useState<"yes" | "no">();
  const [trouble, setTrouble] = useState<Trouble>();
  async function answer(given: "yes" | "no") {
    setPending(given);
    setTrouble(undefined);
    const sent = await ask("PUT", "/v1/account/age", {
      adult: given === "yes",
    });
    if (sent.trouble) setTrouble(sent.trouble);
    else await refresh();
    setPending(undefined);
  }
  return { answer, pending, trouble };
}

// AskAge replaces every page until the account says once whether its owner is 18 or older
export function AskAge() {
  const { answer, pending, trouble } = useAccountAge();
  return (
    <Doorway
      bare
      covers={[]}
      full={pending === "yes" ? 1 : 0.35}
      line="Accounts are for people 18 and older. If you’re younger, yours is deleted in 30 days, and you can download everything in it."
      mood={pending === "yes" ? "carry" : "rest"}
      title="Are you 18 or older?"
    >
      <Said trouble={trouble} wait={0} />
      <Button
        className={TALL}
        disabled={Boolean(pending)}
        loading={pending === "yes"}
        onClick={() => void answer("yes")}
        variant="primary"
      >
        I&rsquo;m 18 or older
      </Button>
      <Button
        className={TALL}
        disabled={Boolean(pending)}
        loading={pending === "no"}
        onClick={() => void answer("no")}
      >
        I&rsquo;m not
      </Button>
    </Doorway>
  );
}
