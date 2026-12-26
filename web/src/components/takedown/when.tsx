"use client";

import { useEffect, useState } from "react";

const MOMENT = new Intl.DateTimeFormat("en-US", {
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
  month: "long",
  weekday: "long",
});
const DAY = new Intl.DateTimeFormat("en-US", { day: "numeric", month: "long" });

export function When({ at, day = false }: { at: string; day?: boolean }) {
  const [shown, setShown] = useState<string>();
  useEffect(
    () => setShown((day ? DAY : MOMENT).format(new Date(at))),
    [at, day],
  );
  return (
    <time className={shown ? undefined : "invisible"} dateTime={at}>
      {shown ?? (day ? "January 1" : "Wednesday, January 1 at 12:00 PM")}
    </time>
  );
}
