"use client";

import { Eye, EyeOff } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { toast } from "@/components/ui/toast";
import { Section } from "@/components/work-page/Section";
import type { SetupsWith } from "@/lib/setups";
import { SETUP_CARDS, SetupCard } from "./SetupCard";
import { changeSetup } from "./setup-context";

const FIRST = 3;

export function UsedIn({
  isOwner,
  used,
  work,
}: {
  isOwner: boolean;
  used: SetupsWith;
  work: string;
}) {
  const router = useRouter();
  const [all, setAll] = useState(false);
  const [busy, setBusy] = useState(false);
  const { off, setups } = used;
  if (!setups.length) return null;
  const count = setups.filter((one) => !one.hidden).length;

  async function change(ask: Promise<number>) {
    setBusy(true);
    if ((await ask) === 200) router.refresh();
    else toast.error("That didn’t work. Try again.");
    setBusy(false);
  }

  return (
    <Section
      action={
        isOwner ? (
          <Switch
            checked={!off}
            disabled={busy}
            label="Show on this page"
            onCheckedChange={(on) =>
              void change(
                fetch("/setups/off", {
                  body: JSON.stringify({ off: !on, work }),
                  headers: { "Content-Type": "application/json" },
                  method: "POST",
                }).then(
                  (answer) => answer.status,
                  () => 0,
                ),
              )
            }
          />
        ) : null
      }
      id="setups"
      title={
        count
          ? `Used in ${count === 1 ? "1 setup" : `${count} setups`}`
          : "Setups"
      }
    >
      {off ? (
        <p className="text-ui text-mute">Visitors don’t see this section.</p>
      ) : (
        <>
          <ul className={SETUP_CARDS}>
            {setups.slice(0, all ? undefined : FIRST).map((setup) => (
              <SetupCard
                action={
                  isOwner ? (
                    <Button
                      aria-label={`${setup.hidden ? "Show" : "Hide"} ${setup.name}`}
                      disabled={busy}
                      onClick={() =>
                        void change(
                          changeSetup(setup.id, {
                            act: "hide",
                            hidden: !setup.hidden,
                            work,
                          }),
                        )
                      }
                      size="compact"
                    >
                      {setup.hidden ? (
                        <Eye aria-hidden="true" />
                      ) : (
                        <EyeOff aria-hidden="true" />
                      )}
                      {setup.hidden ? "Show" : "Hide"}
                    </Button>
                  ) : undefined
                }
                byline
                key={setup.id}
                setup={setup}
              />
            ))}
          </ul>
          {setups.length > FIRST && !all ? (
            <Button className="mt-8" onClick={() => setAll(true)}>
              Show all {setups.length}
            </Button>
          ) : null}
        </>
      )}
    </Section>
  );
}
