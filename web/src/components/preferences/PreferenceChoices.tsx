import type { NsfwPreference } from "@/lib/api/query";

export const ANY_APP = "any";

export const ADULT_CHOICES: {
  value: NsfwPreference;
  label: string;
  note: string;
}[] = [
  { value: "hidden", label: "Hide", note: "Adult work stays out of results." },
  { value: "blurred", label: "Blur", note: "Blur adult covers." },
  { value: "shown", label: "Show", note: "Show adult covers." },
];
