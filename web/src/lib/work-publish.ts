export function previewConflicts(preview: {
  conflicts?: string[] | null;
}): string[] {
  return preview.conflicts ?? [];
}
