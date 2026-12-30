"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, type ReactNode, useState } from "react";
import { TALL } from "@/components/account/fields";
import { textLink } from "@/components/account/SignIn";
import { Shell } from "@/components/layout/Shell";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input, Textarea } from "@/components/ui/input";
import { CONTACT_EMAIL } from "@/lib/contact";
import { sendRequestChange } from "@/lib/takedown-send";
import {
  dueAt,
  type Place,
  placeName,
  type RequestChange,
  type TakedownRequest,
} from "@/lib/takedowns";
import { PlaceRow } from "./Places";
import { When } from "./when";

type Act = (change: RequestChange) => Promise<string | undefined>;

const RESULTS: Record<Place["state"], string> = {
  back: "Back on Illarin",
  court: "Taken down",
  disputed: "Taken down, and disputed",
  down: "Taken down",
  final: "Taken down for good",
  up: "Still on Illarin",
  waiting: "",
};

export function RequestPage({
  request,
  secret,
}: {
  request: TakedownRequest;
  secret: string;
}) {
  const router = useRouter();
  const act: Act = async (change) => {
    const { error } = await sendRequestChange(request.number, secret, change);
    if (!error) router.refresh();
    return error;
  };
  const { about, asked, places, sender, settled, withdrawnAt } = request;
  const disputed = places.filter((one) => one.dispute);
  return (
    <Shell className="max-w-[calc(34rem+2*var(--gutter))] pt-8 pb-section lg:pt-14">
      <p className="text-ui text-mute">Request {request.number}</p>
      <h1 className="mt-1 text-title font-semibold tracking-[-0.03em] text-balance text-ink">
        {headline(request)}
      </h1>
      <div className="mt-3 text-article leading-relaxed text-ink/85">
        <Next request={request} />
      </div>

      {asked && !request.completeAt && !withdrawnAt ? (
        <More act={act} note={asked.note} />
      ) : null}
      {disputed.map((place) => (
        <Disputed act={act} key={place.link} place={place} />
      ))}

      <section aria-labelledby="request-places" className="mt-9">
        <h2 className="mb-3 text-ui font-medium text-ink" id="request-places">
          Where it is
        </h2>
        <ul className="m-0 grid list-none grid-cols-1 gap-2 p-0">
          {places.map((place) => (
            <li key={place.link}>
              <PlaceRow
                bare={
                  about === "picture" ||
                  !["waiting", "up", "back"].includes(place.state)
                }
                note={
                  withdrawnAt ? undefined : RESULTS[place.state] || undefined
                }
                place={place}
              />
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="request-sent" className="mt-9">
        <h2 className="mb-3 text-ui font-medium text-ink" id="request-sent">
          What you sent
        </h2>
        <dl className="grid gap-3 text-ui">
          <Sent
            label={about === "picture" ? "Which picture" : "Your work"}
            value={request.what}
          />
          <Sent label="Link" value={request.whatLink} />
          <Sent label="For" value={request.forWhom} />
          <Sent label="Address" value={sender.address} />
          <Sent label="Phone number" value={sender.phone} />
          <Sent label="Email" value={sender.email} />
          <Sent label="Added" value={request.added ?? ""} />
          <Sent label="Signed" value={sender.name} />
        </dl>
      </section>

      {about === "picture" && !withdrawnAt ? <Elsewhere /> : null}
      {settled || withdrawnAt ? null : <Withdraw act={act} />}
      <p className="mt-8 text-ui text-mute">
        Questions? Write to{" "}
        <a
          className={textLink}
          href={`mailto:${CONTACT_EMAIL}?subject=Request ${request.number}`}
        >
          {CONTACT_EMAIL}
        </a>
        .
      </p>
    </Shell>
  );
}

function headline({
  completeAt,
  places,
  settled,
  withdrawnAt,
}: TakedownRequest) {
  if (withdrawnAt) return "You took this request back";
  if (!completeAt) return "We need something more from you";
  if (!settled) return "We have your request";
  const has = (...states: Place["state"][]) =>
    places.some((one) => states.includes(one.state));
  if (has("disputed")) return "Its creator disputes your claim";
  if (has("court")) return "We’re reading what you sent";
  if (has("back"))
    return has("down", "final")
      ? "Some of it is back on Illarin"
      : "It’s back on Illarin";
  if (has("down", "final"))
    return has("up") ? "We took some of it down" : "We took it down";
  return "We didn’t take it down";
}

function Next({ request }: { request: TakedownRequest }) {
  const { completeAt, places, sender, settled, withdrawnAt } = request;
  if (withdrawnAt) return "Nothing else happens.";
  if (!completeAt) return "Our 48 hours start when you answer.";
  const states = new Set(places.map((one) => one.state));
  if (!settled)
    return (
      <>
        We’ll act on it by <When at={dueAt(request)?.toISOString() ?? ""} />. We
        sent the link to this page to {sender.email} and will write there when
        it’s settled.
      </>
    );
  if (states.has("court"))
    return "It stays down while we do. We’ll write to you when we’re done.";
  if (states.has("disputed")) return null;
  if (
    states.has("back") &&
    !places.some(({ dispute, state }) => dispute && state === "back")
  )
    return request.about === "picture"
      ? "Its creator took the picture out, and staff put the rest back."
      : "Its creator changed it, and staff put it back.";
  if (states.has("back"))
    return "Its creator disputed your claim, and nobody showed us a court case within 14 days.";
  if (settled.note) return settled.note;
  return request.about === "picture"
    ? "Nobody can open it on Illarin anymore. We didn’t tell the person who uploaded it who asked."
    : "Nobody can open it on Illarin anymore. Its creator can dispute your claim, and we’d write to you if they do.";
}

const Sent = ({ label, value }: { label: string; value: string }) =>
  value ? (
    <div className="grid grid-cols-[7.5rem_minmax(0,1fr)] gap-3">
      <dt className="text-mute">{label}</dt>
      <dd className="whitespace-pre-line wrap-anywhere text-ink">{value}</dd>
    </div>
  ) : null;

function Box({ children }: { children: ReactNode }) {
  return (
    <div className="mt-6 grid gap-5 rounded-plate bg-plane p-5 ring-1 ring-rule/60">
      {children}
    </div>
  );
}

function useSending(act: Act) {
  const [sending, setSending] = useState(false);
  const [failed, setFailed] = useState<string>();
  async function send(change: RequestChange) {
    setSending(true);
    setFailed(undefined);
    const error = await act(change);
    setSending(false);
    setFailed(error);
  }
  const trouble = failed ? (
    <p className="text-ui text-stop" role="alert">
      {failed}
    </p>
  ) : null;
  return { send, sending, trouble };
}

function More({ act, note }: { act: Act; note: string }) {
  const { send, sending, trouble } = useSending(act);
  const [words, setWords] = useState("");
  const [empty, setEmpty] = useState(false);
  function submit(event: FormEvent) {
    event.preventDefault();
    if (!words.trim()) return setEmpty(true);
    void send({ act: "add", words: words.trim() });
  }
  return (
    <Box>
      <p className="text-article whitespace-pre-line text-ink">{note}</p>
      <form className="grid gap-4" noValidate onSubmit={submit}>
        <Field
          label="Your answer"
          trouble={empty ? "Write your answer first." : undefined}
        >
          <Textarea
            maxLength={2000}
            onChange={(event) => {
              setWords(event.target.value);
              setEmpty(false);
            }}
            rows={4}
            required
            value={words}
          />
        </Field>
        {trouble}
        <Button
          className={TALL}
          loading={sending}
          type="submit"
          variant="primary"
        >
          Send answer
        </Button>
      </form>
    </Box>
  );
}

function Disputed({ act, place }: { act: Act; place: Place }) {
  const { send, sending, trouble } = useSending(act);
  const [court, setCourt] = useState("");
  const [number, setNumber] = useState("");
  const [missing, setMissing] = useState(false);
  const { dispute, state } = place;
  if (!dispute) return null;
  function submit(event: FormEvent) {
    event.preventDefault();
    if (!court.trim() || !number.trim()) return setMissing(true);
    void send({
      act: "court",
      link: place.link,
      name: court.trim(),
      number: number.trim(),
    });
  }
  return (
    <Box>
      <div className="text-article leading-relaxed text-ink">
        <p>
          {dispute.name} says {placeName(place)} was taken down by mistake,
          under penalty of perjury.
        </p>
        {state === "disputed" ? (
          <p className="mt-2">
            It comes back on{" "}
            <strong className="font-semibold">
              <When at={dispute.until} day />
            </strong>{" "}
            unless you show us before then that you’ve gone to court.
          </p>
        ) : null}
      </div>
      <div className="grid gap-3 border-t border-rule/60 pt-4">
        <dl className="grid gap-3 text-ui">
          <Sent label="Name" value={dispute.name} />
          <Sent label="Address" value={dispute.address} />
          <Sent label="Phone number" value={dispute.phone} />
        </dl>
        <p className="text-meta text-mute">
          They accept legal papers from you at this address. Use these details
          for nothing else.
        </p>
      </div>
      {state === "disputed" ? (
        <form
          className="grid gap-4 border-t border-rule/60 pt-4"
          noValidate
          onSubmit={submit}
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              label="Court"
              trouble={
                missing && !court.trim() ? "Enter the court’s name." : undefined
              }
            >
              <Input
                className={TALL}
                maxLength={200}
                onChange={(event) => setCourt(event.target.value)}
                required
                value={court}
              />
            </Field>
            <Field
              label="Case number"
              trouble={
                missing && !number.trim() ? "Enter the case number." : undefined
              }
            >
              <Input
                className={TALL}
                maxLength={100}
                onChange={(event) => setNumber(event.target.value)}
                required
                value={number}
              />
            </Field>
          </div>
          {trouble}
          <Button
            className={TALL}
            loading={sending}
            type="submit"
            variant="primary"
          >
            Send court case
          </Button>
        </form>
      ) : null}
    </Box>
  );
}

const Elsewhere = () => (
  <section
    aria-labelledby="request-elsewhere"
    className="mt-9 border-t border-rule/60 pt-6 text-ui leading-relaxed text-ink"
  >
    <h2 className="text-ui font-medium" id="request-elsewhere">
      If it’s on other sites too
    </h2>
    <p className="mt-1.5 text-ink/85">
      <a
        className={textLink}
        href="https://stopncii.org"
        rel="noopener noreferrer"
        target="_blank"
      >
        StopNCII.org
      </a>{" "}
      helps keep a picture off large sites without you sending it to anyone. If
      you were under 18 in it, use{" "}
      <a
        className={textLink}
        href="https://takeitdown.ncmec.org"
        rel="noopener noreferrer"
        target="_blank"
      >
        Take It Down
      </a>
      . Both are free.
    </p>
  </section>
);

function Withdraw({ act }: { act: Act }) {
  const { send, sending, trouble } = useSending(act);
  const [sure, setSure] = useState(false);
  return (
    <div className="mt-8 grid justify-items-start gap-3">
      {trouble}
      {sure ? (
        <div className="flex flex-wrap items-center gap-2.5">
          <Button
            loading={sending}
            onClick={() => send({ act: "withdraw" })}
            variant="stop"
          >
            Take it back for good
          </Button>
          <Button onClick={() => setSure(false)} variant="ghost">
            Cancel
          </Button>
        </div>
      ) : (
        <Button onClick={() => setSure(true)}>Take back this request</Button>
      )}
    </div>
  );
}
