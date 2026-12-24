"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { ANY_APP } from "@/components/preferences/PreferenceChoices";
import { Segmented } from "@/components/ui/segmented";
import {
  type AppName,
  fetchApps,
  fetchPreferences,
  type NsfwPreference,
  saveAppPreference,
  saveNsfwPreference,
  workKeys,
} from "@/lib/api/query";

const PREFERENCES_KEY = ["account", "preferences"] as const;

const ADULT: { label: string; note: string; value: NsfwPreference }[] = [
  { label: "Hide", note: "You won't see adult works.", value: "hidden" },
  { label: "Blur", note: "Adult covers are blurred.", value: "blurred" },
  { label: "Show", note: "Adult covers are shown.", value: "shown" },
];

export function useBrowseChoices(apps?: AppName[]) {
  const queryClient = useQueryClient();
  const [failed, setFailed] = useState(false);
  const known = useQuery({
    initialData: apps,
    queryFn: fetchApps,
    queryKey: ["apps"],
  });
  const chosen = useQuery({
    queryFn: fetchPreferences,
    queryKey: PREFERENCES_KEY,
  });

  async function save(
    part: { app?: string; nsfwPreference?: NsfwPreference },
    write: () => Promise<void>,
  ) {
    const before = chosen.data;
    setFailed(false);
    queryClient.setQueryData(PREFERENCES_KEY, { ...before, ...part });
    try {
      await write();
      await queryClient.invalidateQueries({ queryKey: workKeys.all });
    } catch {
      queryClient.setQueryData(PREFERENCES_KEY, before);
      setFailed(true);
    }
  }

  return {
    adult: chosen.data?.nsfwPreference ?? null,
    app: chosen.data ? (chosen.data.app ?? null) : null,
    apps: known.data ?? [],
    failed: failed || chosen.isError || known.isError,
    pickAdult: (next: NsfwPreference) =>
      void save({ nsfwPreference: next }, () => saveNsfwPreference(next)),
    pickApp: (next: string) =>
      void save({ app: next }, () => saveAppPreference(next, true)),
    ready: Boolean(chosen.data && known.data),
  };
}

type Choices = ReturnType<typeof useBrowseChoices>;

export function AppChoice({ choices }: { choices: Choices }) {
  return (
    <Segmented
      aria-label="Your app"
      className="w-full sm:w-auto"
      disabled={!choices.ready}
      name="app"
      onValueChange={choices.pickApp}
      options={[
        ...choices.apps.map((app) => ({ label: app.label, value: app.id })),
        { label: "Any app", value: ANY_APP },
      ]}
      value={choices.app}
    />
  );
}

export function AdultChoice({ choices }: { choices: Choices }) {
  return (
    <Segmented
      aria-label="Adult works"
      className="w-full sm:w-auto"
      disabled={!choices.ready}
      name="adult"
      onValueChange={choices.pickAdult}
      options={ADULT}
      value={choices.adult}
    />
  );
}

export const adultNote = (choices: Choices) =>
  `${ADULT.find((one) => one.value === choices.adult)?.note ?? ""} Blur and Show are for 18 and over.`.trim();
