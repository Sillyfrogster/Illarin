"use client";

import { TriangleAlert } from "lucide-react";
import { useRouter } from "next/navigation";
import { type FormEvent, useRef, useState } from "react";
import { TALL } from "@/components/account/fields";
import { Shell } from "@/components/layout/Shell";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input, Textarea } from "@/components/ui/input";
import { sendDispute } from "@/lib/takedown-send";
import { type Claim, type PlaceWork, sameName } from "@/lib/takedowns";
import { workHref } from "@/lib/work-url";
import { ClaimWords } from "./ClaimWords";
import { PlaceRow } from "./Places";
import { Signature } from "./Signature";
import { Agree } from "./TakedownForm";

type Troubles = Partial<
  Record<"address" | "court" | "mistake" | "name" | "phone" | "signed", string>
>;

export function DisputeForm({
  claim,
  work,
}: {
  claim: Claim;
  work: PlaceWork;
}) {
  const router = useRouter();
  const form = useRef<HTMLFormElement>(null);
  const [name, setName] = useState("");
  const [address, setAddress] = useState("");
  const [phone, setPhone] = useState("");
  const [signed, setSigned] = useState("");
  const [mistake, setMistake] = useState(false);
  const [court, setCourt] = useState(false);
  const [troubles, setTroubles] = useState<Troubles>({});
  const [failed, setFailed] = useState<string>();
  const [sending, setSending] = useState(false);
  const clear = (field: keyof Troubles) =>
    setTroubles((now) => ({ ...now, [field]: undefined }));

  async function submit(event: FormEvent) {
    event.preventDefault();
    const found: Troubles = {
      ...(name.trim() ? {} : { name: "Enter your full name." }),
      ...(address.trim() ? {} : { address: "Enter your address." }),
      ...(phone.trim() ? {} : { phone: "Enter your phone number." }),
      ...(mistake ? {} : { mistake: "Tick this if it’s true." }),
      ...(court
        ? {}
        : { court: "You can only dispute a claim if you accept this." }),
      ...(!signed.trim()
        ? { signed: "Type your name to sign." }
        : name.trim() && !sameName(name, signed)
          ? { signed: "This has to match your full name above." }
          : {}),
    };
    setTroubles(found);
    setFailed(undefined);
    if (Object.keys(found).length) {
      requestAnimationFrame(() =>
        form.current
          ?.querySelector<HTMLElement>("[aria-invalid=true]")
          ?.focus(),
      );
      return;
    }
    setSending(true);
    const { error } = await sendDispute(work.id, {
      address,
      court,
      mistake,
      name,
      phone,
      request: claim.request,
      signed,
    });
    if (!error) {
      router.push(workHref(work.id, work.name));
      router.refresh();
      return;
    }
    setSending(false);
    setFailed(error);
  }

  return (
    <Shell className="max-w-[calc(34rem+2*var(--gutter))] pt-8 pb-section lg:pt-14">
      <h1 className="text-title font-semibold tracking-[-0.03em] text-balance text-ink">
        Dispute the claim on {work.name}
      </h1>
      <div className="mt-6 grid grid-cols-1 gap-4">
        <PlaceRow
          bare={false}
          place={{ link: workHref(work.id, work.name), state: "down", work }}
        />
        <ClaimWords claim={claim} type={work.type} />
      </div>

      <p className="mt-7 flex gap-3 rounded-plate bg-stop-wash p-4 text-ui leading-relaxed text-ink">
        <TriangleAlert
          aria-hidden="true"
          className="mt-0.5 size-4.5 shrink-0 text-stop"
        />
        <span>
          <strong className="font-semibold">
            {claim.claimant} gets everything you fill in here,
          </strong>{" "}
          including your address and phone number. US law expects that. They can
          use it to take you to court.
        </span>
      </p>

      <form className="mt-7 grid gap-6" noValidate onSubmit={submit} ref={form}>
        <Field htmlFor="dispute-name" label="Full name" trouble={troubles.name}>
          <Input
            autoComplete="name"
            className={TALL}
            id="dispute-name"
            maxLength={200}
            onChange={(event) => {
              setName(event.target.value);
              clear("name");
            }}
            required
            value={name}
          />
        </Field>
        <Field
          htmlFor="dispute-address"
          label="Address"
          trouble={troubles.address}
        >
          <Textarea
            autoComplete="street-address"
            className="min-h-20"
            id="dispute-address"
            maxLength={500}
            onChange={(event) => {
              setAddress(event.target.value);
              clear("address");
            }}
            rows={2}
            required
            value={address}
          />
        </Field>
        <Field
          htmlFor="dispute-phone"
          label="Phone number"
          trouble={troubles.phone}
        >
          <Input
            autoComplete="tel"
            className={TALL}
            id="dispute-phone"
            maxLength={50}
            onChange={(event) => {
              setPhone(event.target.value);
              clear("phone");
            }}
            type="tel"
            required
            value={phone}
          />
        </Field>
        <section
          aria-label="Sign"
          className="grid gap-4 border-t border-rule/60 pt-6"
        >
          <Agree
            checked={mistake}
            id="dispute-mistake"
            label={`Under penalty of perjury, I believe in good faith that ${work.name} was taken down by mistake.`}
            onChange={(on) => {
              setMistake(on);
              clear("mistake");
            }}
            trouble={troubles.mistake}
          />
          <Agree
            checked={court}
            id="dispute-court"
            label={`I accept the federal court for where I live, or the Eastern District of Virginia if I live outside the United States. I’ll accept legal papers from ${claim.claimant}.`}
            onChange={(on) => {
              setCourt(on);
              clear("court");
            }}
            trouble={troubles.court}
          />
          <Signature
            hint={`${claim.claimant} then has 14 days to show us they’ve gone to court. If they don’t, ${work.name} comes back.`}
            id="dispute-signed"
            label="Sign with your full name"
            onChange={(value) => {
              setSigned(value);
              clear("signed");
            }}
            trouble={troubles.signed}
            value={signed}
          />
        </section>
        {failed ? (
          <p className="text-ui text-stop" role="alert">
            {failed}
          </p>
        ) : null}
        <div className="grid gap-2.5 sm:grid-cols-[1fr_auto]">
          <Button
            className={`${TALL} min-w-0`}
            loading={sending}
            type="submit"
            variant="primary"
          >
            <span className="truncate">Send this to {claim.claimant}</span>
          </Button>
          <Button
            className={TALL}
            onClick={() => router.push(workHref(work.id, work.name))}
            variant="ghost"
          >
            Cancel
          </Button>
        </div>
      </form>
    </Shell>
  );
}
