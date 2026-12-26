import type { WorkDetail } from "@/lib/api/query";
import { forgetSessionPreference } from "@/lib/nsfw-preference";

export const ADULT_COOKIE = "illarin_adult";

export type AgeAnswer = "yes" | "no";

export const answerIn = (kept?: string): AgeAnswer | undefined =>
  kept === "yes" || kept === "no" ? kept : undefined;

export const readAge = () =>
  answerIn(
    document.cookie.match(new RegExp(`(?:^|; )${ADULT_COOKIE}=(\\w+)`))?.[1],
  );

export function rememberAge(answer: AgeAnswer) {
  if (answer === "no") forgetSessionPreference();
  // biome-ignore lint/suspicious/noDocumentCookie: Safari has no Cookie Store API, and the server reads this cookie on the next request.
  document.cookie = `${ADULT_COOKIE}=${answer}; path=/; max-age=31536000; samesite=lax`;
}

// search engines keep no cookies, and they ask pages with an age question to let them in
export const isSearchEngine = (agent: string) =>
  /\b(googlebot|bingbot|duckduckbot|applebot)\b/i.test(agent);

// what someone sees of an adult work before they say they are 18 or older
export const coverOnly = (work: WorkDetail): WorkDetail => ({
  ...work,
  parts: {},
  look: { ...work.look, added: [] },
  extensionDependencies: [],
  media: work.media.filter((one) => one.isCover),
});
