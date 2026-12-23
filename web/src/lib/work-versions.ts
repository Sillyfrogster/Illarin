import type { RecordedVersion } from "@/lib/api/query";

export function versionTitle(version: RecordedVersion): string {
  if (version.initial) return "First recorded";
  if (version.number === 1) return "First published";
  return `Version ${version.number}`;
}

export function versionSummary(
  version: RecordedVersion,
  typeName: string,
): string {
  if (version.summary) return version.summary;
  if (version.initial) {
    return `Recorded from what this ${typeName} already was when Illarin began keeping history.`;
  }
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
