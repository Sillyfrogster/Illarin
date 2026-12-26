"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, type ReactNode, useRef, useState } from "react";
import { TALL } from "@/components/account/fields";
import { textLink } from "@/components/account/SignIn";
import { Shell } from "@/components/layout/Shell";
import { Button } from "@/components/ui/button";
import { CheckboxRow } from "@/components/ui/checkbox";
import { Field } from "@/components/ui/field";
import { Input, Textarea } from "@/components/ui/input";
import { RadioGroup } from "@/components/ui/radio-group";
import { cn, focusRing } from "@/lib/cn";
import { CONTACT_EMAIL } from "@/lib/contact";
import { sendTakedownRequest, UNSENT } from "@/lib/takedown-send";
import {
  type About,
  HOURS_TO_ACT,
  isEmail,
  type Place,
  sameName,
} from "@/lib/takedowns";
import { Places } from "./Places";
import { Signature } from "./Signature";

const KINDS: { about: About; hint: string; label: string }[] = [
  {
    about: "picture",
    hint: "Real, edited or made with AI. You can ask for someone else too.",
    label: "A sexual picture of me",
  },
  {
    about: "copyright",
    hint: "Your writing, art or code, posted without your permission.",
    label: "My own work",
  },
];

const EMPTY = {
  address: "",
  email: "",
  forWhom: "",
  name: "",
  phone: "",
  signed: "",
  what: "",
  whatLink: "",
};
type Typed = typeof EMPTY;
type Troubles = Partial<
  Record<keyof Typed | "faith" | "places" | "truth", string>
>;

const isLink = (typed: string) => /^https?:\/\/\S+\.\S+$/.test(typed.trim());

function troublesOf(
  about: About,
  typed: Typed,
  places: Place[],
  other: boolean,
  faith: boolean,
  truth: boolean,
): Troubles {
  const need = (value: string, line: string) =>
    value.trim() ? undefined : line;
  const shared = {
    email: isEmail(typed.email)
      ? undefined
      : "Enter an email address we can write to.",
    faith: faith ? undefined : "Tick this if it’s true.",
    places: places.length ? undefined : "Paste a link to it on Illarin.",
    signed: need(typed.signed, "Type your name to sign."),
  };
  const found: Troubles =
    about === "picture"
      ? {
          ...shared,
          forWhom: other ? need(typed.forWhom, "Enter their name.") : undefined,
        }
      : {
          ...shared,
          address: need(typed.address, "Enter your address."),
          name: need(typed.name, "Enter your full name."),
          phone: need(typed.phone, "Enter your phone number."),
          signed:
            shared.signed ??
            (typed.name.trim() && !sameName(typed.name, typed.signed)
              ? "This has to match your full name above."
              : undefined),
          truth: truth ? undefined : "Tick this if it’s true.",
          what: need(typed.what, "Say what your work is."),
          whatLink:
            typed.whatLink.trim() && !isLink(typed.whatLink)
              ? "Paste the whole link, starting with https://."
              : undefined,
        };
  return Object.fromEntries(
    Object.entries(found).filter(([, line]) => line),
  ) as Troubles;
}

export function TakedownForm({
  place,
  start,
}: {
  place?: Place;
  start?: About;
}) {
  const router = useRouter();
  const form = useRef<HTMLFormElement>(null);
  const [about, setAbout] = useState<About | undefined>(start);
  const [typed, setTyped] = useState(EMPTY);
  const [places, setPlaces] = useState<Place[]>(place ? [place] : []);
  const [other, setOther] = useState(false);
  const [faith, setFaith] = useState(false);
  const [truth, setTruth] = useState(false);
  const [troubles, setTroubles] = useState<Troubles>({});
  const [failed, setFailed] = useState<ReactNode>();
  const [sending, setSending] = useState(false);

  const clear = (field: keyof Troubles) =>
    setTroubles((now) => ({ ...now, [field]: undefined }));
  const type = (field: keyof Typed) => (value: string) => {
    setTyped((now) => ({ ...now, [field]: value }));
    clear(field);
  };
  const field = (name: keyof Typed) => ({
    id: `takedown-${name}`,
    onChange: (event: { target: { value: string } }) =>
      type(name)(event.target.value),
    value: typed[name],
  });

  function choose(next: About) {
    setAbout(next);
    setTroubles({});
    setFaith(false);
    window.history.replaceState(
      null,
      "",
      `?${new URLSearchParams({
        about: next,
        ...(place?.work ? { work: place.work.id } : {}),
      })}`,
    );
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!about) return;
    const found = troublesOf(about, typed, places, other, faith, truth);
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
    const { status, value } = await sendTakedownRequest({
      about,
      forWhom: about === "picture" && other ? typed.forWhom.trim() : "",
      links: places.map((one) => one.link),
      sender: {
        address: about === "copyright" ? typed.address.trim() : "",
        email: typed.email.trim(),
        name: typed.signed.trim(),
        phone: about === "copyright" ? typed.phone.trim() : "",
      },
      what: typed.what.trim(),
      whatLink: about === "copyright" ? typed.whatLink.trim() : "",
    });
    if (value) {
      router.push(`/takedown/${value.number}?key=${value.key}`);
      return;
    }
    setSending(false);
    setFailed(
      status === 429 ? (
        <>
          You’ve sent 10 requests today. Write to <Mail /> with the rest.
        </>
      ) : status === 503 ? (
        <>
          The form isn’t working. Write to <Mail /> instead.
        </>
      ) : (
        UNSENT
      ),
    );
  }

  return (
    <Shell className="max-w-[calc(34rem+2*var(--gutter))] pt-8 pb-section lg:pt-14">
      <h1 className="text-display font-semibold tracking-[-0.035em] text-balance text-ink">
        Ask for a takedown
      </h1>
      <p className="mt-3 text-article leading-relaxed text-mute">
        You don’t need an account. We act on every complete request within{" "}
        {HOURS_TO_ACT} hours.
      </p>

      <fieldset className="mt-8 border-0 p-0">
        <legend className="mb-3 p-0 text-ui font-medium text-ink">
          What should come down?
        </legend>
        <div className="grid gap-2.5 sm:grid-cols-2">
          {KINDS.map((kind) => (
            <label
              className={cn(
                "grid cursor-pointer content-start gap-1 rounded-art border-2 bg-fill p-4 transition-colors duration-80 has-focus-visible:ring-1 has-focus-visible:ring-accent",
                about === kind.about
                  ? "border-action bg-accent-wash"
                  : "border-transparent hover:bg-fill-hover",
              )}
              key={kind.about}
            >
              <input
                checked={about === kind.about}
                className="sr-only"
                name="about"
                onChange={() => choose(kind.about)}
                type="radio"
                value={kind.about}
              />
              <span className="text-article leading-snug font-semibold text-ink">
                {kind.label}
              </span>
              <span
                className={cn(
                  "text-meta",
                  about === kind.about ? "text-ink/75" : "text-mute",
                )}
              >
                {kind.hint}
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      {about ? (
        <form
          className="mt-9 grid animate-fade gap-6"
          key={about}
          noValidate
          onSubmit={submit}
          ref={form}
        >
          {about === "copyright" ? (
            <>
              <Field
                htmlFor="takedown-what"
                label="What is your work?"
                trouble={troubles.what}
              >
                <Textarea
                  maxLength={1000}
                  placeholder="My character Mirelle, and the painting I made of her"
                  rows={3}
                  {...field("what")}
                />
              </Field>
              <Field
                htmlFor="takedown-whatLink"
                label="Link to your work, if there is one"
                trouble={troubles.whatLink}
              >
                <Input
                  autoCapitalize="none"
                  className={TALL}
                  inputMode="url"
                  maxLength={500}
                  spellCheck={false}
                  {...field("whatLink")}
                />
              </Field>
            </>
          ) : null}

          <Places
            bare={about === "picture"}
            label={
              about === "picture"
                ? "Where is it on Illarin?"
                : "Where is the copy on Illarin?"
            }
            onChange={(next, trouble) => {
              setPlaces(next);
              setTroubles((now) => ({ ...now, places: trouble }));
            }}
            places={places}
            trouble={troubles.places}
          />

          {about === "picture" ? (
            <>
              <Field
                htmlFor="takedown-what"
                label="Which picture, if there are several"
              >
                <Input className={TALL} maxLength={500} {...field("what")} />
              </Field>
              <div className="grid gap-1">
                <p
                  className="text-ui font-medium text-ink"
                  id="takedown-who-label"
                >
                  Who is in it?
                </p>
                <RadioGroup
                  aria-labelledby="takedown-who-label"
                  onValueChange={(who) => {
                    setOther(who === "other");
                    setFaith(false);
                  }}
                  options={[
                    { label: "Me", value: "me" },
                    { label: "Someone I’m asking for", value: "other" },
                  ]}
                  value={other ? "other" : "me"}
                />
              </div>
              {other ? (
                <Field
                  htmlFor="takedown-forWhom"
                  label="Their name"
                  trouble={troubles.forWhom}
                >
                  <Input
                    autoComplete="off"
                    className={TALL}
                    maxLength={200}
                    {...field("forWhom")}
                  />
                </Field>
              ) : null}
            </>
          ) : (
            <section
              aria-labelledby="takedown-you"
              className="grid gap-6 border-t border-rule/60 pt-7"
            >
              <div>
                <h2
                  className="text-name-s font-semibold tracking-[-0.02em] text-ink"
                  id="takedown-you"
                >
                  About you
                </h2>
                <p className="mt-1.5 text-ui text-mute">
                  The creator sees your name and what you say your work is. They
                  don’t see your address, phone number or email address.
                </p>
              </div>
              <Field
                htmlFor="takedown-name"
                label="Full name"
                trouble={troubles.name}
              >
                <Input
                  autoComplete="name"
                  className={TALL}
                  maxLength={200}
                  {...field("name")}
                />
              </Field>
              <Field
                htmlFor="takedown-address"
                label="Address"
                trouble={troubles.address}
              >
                <Textarea
                  autoComplete="street-address"
                  className="min-h-20"
                  maxLength={500}
                  rows={2}
                  {...field("address")}
                />
              </Field>
              <Field
                htmlFor="takedown-phone"
                label="Phone number"
                trouble={troubles.phone}
              >
                <Input
                  autoComplete="tel"
                  className={TALL}
                  maxLength={50}
                  type="tel"
                  {...field("phone")}
                />
              </Field>
            </section>
          )}

          <Field
            hint="We write here when it’s settled, or if we need more."
            htmlFor="takedown-email"
            label="Email"
            trouble={troubles.email}
          >
            <Input
              autoCapitalize="none"
              autoComplete="email"
              className={TALL}
              maxLength={320}
              spellCheck={false}
              type="email"
              {...field("email")}
            />
          </Field>

          <section
            aria-label="Sign"
            className="grid gap-4 border-t border-rule/60 pt-6"
          >
            <Agree
              checked={faith}
              id="takedown-faith"
              label={
                about === "picture"
                  ? other
                    ? `${typed.forWhom.trim() || "This person"} didn’t agree to this picture being here.`
                    : "I didn’t agree to this picture being here."
                  : "I believe in good faith that this use isn’t allowed by me, my agent or the law."
              }
              onChange={(on) => {
                setFaith(on);
                clear("faith");
              }}
              trouble={troubles.faith}
            />
            {about === "copyright" ? (
              <Agree
                checked={truth}
                id="takedown-truth"
                label="What I wrote is accurate and, under penalty of perjury, I own the work or can act for its owner."
                onChange={(on) => {
                  setTruth(on);
                  clear("truth");
                }}
                trouble={troubles.truth}
              />
            ) : null}
            <Signature
              hint={
                about === "picture" ? (
                  "We never tell the person who uploaded it who asked."
                ) : (
                  <>
                    Lying in a claim can make you owe{" "}
                    <Link
                      className={textLink}
                      href="/legal/dmca#false-claims"
                      target="_blank"
                    >
                      damages and legal costs
                    </Link>
                    .
                  </>
                )
              }
              id="takedown-signed"
              label={
                about === "picture"
                  ? "Sign with your name"
                  : "Sign with your full name"
              }
              onChange={type("signed")}
              trouble={troubles.signed}
              value={typed.signed}
            />
          </section>

          {failed ? (
            <p className="text-ui text-stop" role="alert">
              {failed}
            </p>
          ) : null}
          <Button
            className={TALL}
            loading={sending}
            type="submit"
            variant="primary"
          >
            Send request
          </Button>
        </form>
      ) : null}

      <p className="mt-8 text-ui text-mute">
        {about ? "Rather write to us?" : "For anything else,"}{" "}
        {about ? null : "write to "}
        <Mail />
        {about ? null : "."}
      </p>
    </Shell>
  );
}

const Mail = () => (
  <a
    className={cn(textLink, focusRing, "rounded-chip")}
    href={`mailto:${CONTACT_EMAIL}`}
  >
    {CONTACT_EMAIL}
  </a>
);

export function Agree({
  checked,
  id,
  label,
  onChange,
  trouble,
}: {
  checked: boolean;
  id: string;
  label: ReactNode;
  onChange: (on: boolean) => void;
  trouble?: string;
}) {
  return (
    <div>
      <CheckboxRow
        aria-describedby={trouble ? `${id}-trouble` : undefined}
        aria-invalid={Boolean(trouble) || undefined}
        checked={checked}
        id={id}
        label={label}
        onCheckedChange={onChange}
      />
      {trouble ? (
        <p
          className="pl-6.5 text-meta text-stop"
          id={`${id}-trouble`}
          role="alert"
        >
          {trouble}
        </p>
      ) : null}
    </div>
  );
}
