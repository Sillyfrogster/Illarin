"use client";

import { ReportDialog } from "@/components/report/ReportDialog";
import { reportProfile } from "@/lib/api/profile";
import { useProfile } from "./profile-context";

const REASONS = [
  { value: "minors", label: "Sexual content involving minors" },
  {
    value: "person",
    label: "Private details, or sexual content about a real person",
  },
  { value: "harassment", label: "Harassment or hate" },
  { value: "stolen", label: "Posts other people’s work as their own" },
  { value: "impersonation", label: "Pretends to be someone else" },
  { value: "spam", label: "Spam or a scam" },
  { value: "other", label: "Something else" },
] as const;

export function ReportProfile(shown: {
  onOpenChange: (open: boolean) => void;
  open: boolean;
}) {
  const { profile } = useProfile();
  return (
    <ReportDialog
      {...shown}
      creator={profile.handle}
      name={profile.displayName.trim() || profile.handle}
      reasons={REASONS}
      returnTo={`/@${profile.handle}`}
      send={(report) => reportProfile(profile.handle, report)}
    />
  );
}
