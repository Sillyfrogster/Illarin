export function readableDate(value: string): string {
  return new Date(value).toLocaleDateString("en-US", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

export function readableMoment(value: string): string {
  return new Date(value).toLocaleString("en-US", {
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function shortMoment(value: string): string {
  return new Date(value).toLocaleString("en-US", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

const CLOCK = new Intl.DateTimeFormat("en-US", {
  hour: "numeric",
  minute: "2-digit",
});

// the day by name when it is close, with the year only when it is another one
export function nearMoment(value: string, from = new Date()): string {
  const at = new Date(value);
  const midnight = (day: Date) =>
    new Date(day.getFullYear(), day.getMonth(), day.getDate()).getTime();
  const away = Math.round((midnight(at) - midnight(from)) / 86_400_000);
  const named = { "-1": "yesterday", 0: "today", 1: "tomorrow" }[away];
  const day =
    named ??
    new Intl.DateTimeFormat("en-US", {
      day: "numeric",
      month: "short",
      year: at.getFullYear() === from.getFullYear() ? undefined : "numeric",
    }).format(at);
  return `${day} at ${CLOCK.format(at)}`;
}
