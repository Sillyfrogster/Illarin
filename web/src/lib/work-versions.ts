import type { RecordedVersion } from "@/lib/api/query";
import { versionTag } from "@/lib/version-label";

export function versionTitle(version: RecordedVersion): string {
  if (version.initial) return "First recorded";
  if (version.number === 1) return "First published";
  return `Version ${version.number}`;
}

// the creator's own label when there is one, else its place in the history
export function versionName(version: RecordedVersion): string {
  return version.versionLabel
    ? versionTag(version.versionLabel)
    : versionTitle(version);
}

// readers get the reason without the date it was withdrawn
export function isWithdrawn(version: RecordedVersion): boolean {
  return Boolean(version.withdrawnAt || version.withdrawalExplanation);
}

export function versionSummary(
  version: RecordedVersion,
  typeName: string,
): string {
  if (isWithdrawn(version))
    return `Withdrawn. ${version.withdrawalExplanation ?? ""}`.trim();
  if (version.summary) return version.summary;
  if (version.initial) return "The first version on Illarin.";
  return version.number === 1
    ? `The version this ${typeName} was first published as.`
    : "";
}

export function versionDate(version: RecordedVersion): string {
  return new Date(version.recordedAt).toLocaleDateString("en-US", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

const NOTE_FOLD = 280;

export function isLongNote(notes: string): boolean {
  return notes.length > NOTE_FOLD;
}

export function earlierVersions(
  versions: RecordedVersion[],
  version: RecordedVersion,
): RecordedVersion[] {
  return versions
    .filter((one) => one.number < version.number)
    .sort((one, other) => other.number - one.number);
}

export function versionAnchor(version: RecordedVersion): string {
  return `version-${version.number}`;
}
