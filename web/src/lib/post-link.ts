const LONGEST = 80;

// the server names a post's address by the same rule
export function normalizedSlug(candidate: string): string {
  const slug = candidate
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  if (slug.length <= LONGEST) return slug;
  const at = slug.lastIndexOf("-", LONGEST);
  return slug.slice(0, at > 0 ? at : LONGEST);
}
