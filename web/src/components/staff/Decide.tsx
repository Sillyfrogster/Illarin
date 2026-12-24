"use client";

import {
  ArrowUpRight,
  Ban,
  Check,
  EyeOff,
  RotateCcw,
  ShieldOff,
} from "lucide-react";
import { useState } from "react";
import type { BrowseType } from "@/lib/api/query";
import type { ReportReason } from "@/lib/api/shapes";
import {
  type CaseDetails,
  sendAdult,
  sendCleared,
  sendKeptDown,
  sendPassed,
  sendRestoredWork,
  sendRestriction,
  sendSuspension,
  sendTakedown,
} from "@/lib/api/staff";
import { useAuth } from "@/lib/auth";
import { TYPE_LABELS } from "@/lib/work-types";
import { useHeld } from "./held";
import { Suspend } from "./Lock";
import { Deed, Deeds, Reason } from "./Reason";

// what the creator reads first when staff act for this reason, for staff to finish
const OPENERS: Record<ReportReason, string> = {
  adult: "It has adult content and isn’t marked as adult.",
  harassment: "It attacks a person or a group.",
  harmful: "It does something harmful to people’s devices or data.",
  impersonation: "It pretends to be someone else.",
  minors: "It has sexual content involving minors.",
  other: "",
  person: "It gives private details about a real person.",
  spam: "It’s spam.",
  stolen: "It’s someone else’s work, posted without their permission.",
};

export function Decide({
  data,
  onDone,
}: {
  data: CaseDetails;
  onDone: () => void;
}) {
  const { account } = useAuth();
  const { hold } = useHeld();
  const [step, setStep] = useState<
    "" | "down" | "keep" | "pass" | "restrict" | "suspend"
  >("");
  const { again, handle, id, reason, work } = data.case;
  const isAdmin = account?.role === "admin";
  const cancel = () => setStep("");
  const reader = handle || "the creator";
  const finish = (said: string, send: Parameters<typeof hold>[0]["send"]) => {
    hold({ about: id, closes: true, said, send });
    onDone();
  };

  if (step === "pass")
    return (
      <Reason
        action="Pass to the admins"
        label="What the admins should know"
        onCancel={cancel}
        onReason={(note) =>
          finish(
            `${work?.name ?? `@${handle}`} was passed to the admins.`,
            () => sendPassed(id, note),
          )
        }
      />
    );
  if (step === "suspend")
    return (
      <Suspend
        handle={handle}
        onCancel={cancel}
        onSuspend={(why, days) =>
          finish(`${handle} is suspended.`, () =>
            sendSuspension(handle, why, days),
          )
        }
        start={OPENERS[reason ?? "other"]}
      />
    );
  if (step === "restrict")
    return (
      <Reason
        action={`Restrict ${handle}`}
        hint="Hides their name, picture, biography and links. Their works stay up."
        label={`What ${handle} will read`}
        onCancel={cancel}
        onReason={(why) =>
          finish(`${handle}’s profile is restricted.`, () =>
            sendRestriction(handle, why),
          )
        }
        stop
      />
    );
  if (work && step === "keep")
    return (
      <Reason
        action="Keep it down"
        hint="This is final. They can’t ask again."
        label={`What ${reader} will read`}
        onCancel={cancel}
        onReason={(why) =>
          finish(`${work.name} stays down.`, () => sendKeptDown(work.id, why))
        }
        stop
      />
    );
  if (work && step === "down")
    return (
      <Reason
        action="Take it down"
        hint={`Only ${reader} and staff can open it after this. They can fix it and ask you once to look again.`}
        label={`What ${reader} will read`}
        onCancel={cancel}
        onReason={(why) =>
          finish(`${work.name} was taken down.`, () =>
            sendTakedown(work.id, why),
          )
        }
        start={OPENERS[reason ?? "other"]}
        stop
      />
    );

  const passOn = isAdmin ? null : (
    <Deed icon={ArrowUpRight} onClick={() => setStep("pass")}>
      Pass to an admin
    </Deed>
  );
  if (work && again)
    return (
      <Deeds>
        <Deed
          icon={RotateCcw}
          onClick={() =>
            finish(`${work.name} is back.`, () => sendRestoredWork(work.id))
          }
          variant="primary"
        >
          Restore it
        </Deed>
        <Deed icon={ShieldOff} onClick={() => setStep("keep")}>
          Keep it down
        </Deed>
        {passOn}
      </Deeds>
    );
  return (
    <Deeds>
      {work ? (
        <>
          <Deed icon={ShieldOff} onClick={() => setStep("down")}>
            Take down
          </Deed>
          {work.adult ? null : (
            <Deed
              icon={EyeOff}
              onClick={() =>
                finish(`${work.name} is marked as adult.`, () =>
                  sendAdult(work.id, true),
                )
              }
            >
              Mark as adult
            </Deed>
          )}
        </>
      ) : isAdmin ? (
        <>
          <Deed icon={EyeOff} onClick={() => setStep("restrict")}>
            Restrict profile
          </Deed>
          <Deed icon={Ban} onClick={() => setStep("suspend")}>
            Suspend
          </Deed>
        </>
      ) : null}
      <Deed
        icon={Check}
        onClick={() =>
          finish(
            work
              ? `The ${TYPE_LABELS[work.type as BrowseType].toLowerCase()} stays up.`
              : "The profile stays as it is.",
            () => sendCleared(id),
          )
        }
      >
        Nothing wrong
      </Deed>
      {passOn}
    </Deeds>
  );
}
