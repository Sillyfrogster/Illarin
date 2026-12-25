"use client";

import { Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { newSetup } from "@/components/setup/AddToSetup";
import { SETUP_CARDS, SetupCard } from "@/components/setup/SetupCard";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { Section } from "@/components/work-page/Section";
import { useProfile } from "./profile-context";

export function Setups() {
  const { profile, setups } = useProfile();
  return (
    <Section
      action={profile.isOwner ? <NewSetup /> : null}
      id="setups"
      title="Setups"
    >
      {setups.length ? (
        <ul className={SETUP_CARDS}>
          {setups.map((setup) => (
            <SetupCard key={setup.id} setup={setup} />
          ))}
        </ul>
      ) : (
        <p className="max-w-[38rem] text-ui text-mute">
          A setup is a page of works that go together, yours or anyone’s, with
          your words beside each one. People can send them all to their app at
          once.
        </p>
      )}
    </Section>
  );
}

function NewSetup() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <Button
      loading={busy}
      onClick={async () => {
        setBusy(true);
        const id = await newSetup({ items: [], name: "", note: "" });
        if (id) return router.push(`/s/${id}?edit=true`);
        setBusy(false);
        toast.error("That didn’t work. Try again.");
      }}
    >
      <Plus aria-hidden="true" /> New setup
    </Button>
  );
}
