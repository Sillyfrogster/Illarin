const NAMES: Record<string, string> = {
  advanced_settings: "More settings",
  completion_settings: "Replies",
  gallery: "Pictures",
  lorebook_entries: "Entries",
  preserved_data: "Other details",
  prompt_fragments: "Prompts",
  prompt_nudges: "Lines the app adds",
  prompt_variables: "Options",
  sampler_settings: "Settings",
  theme_controls: "Details",
  theme_tokens: "Colors",
};

export function replacementSubjectLabel(subject: string): string {
  const words = subject.replaceAll("_", " ");
  return NAMES[subject] ?? words.charAt(0).toUpperCase() + words.slice(1);
}
