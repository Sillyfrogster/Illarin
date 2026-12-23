export const FEATURED_LIMIT = 4;

/** Pins a work to the end of the featured four, or unpins it */
export function toggleFeatured(featured: string[], workId: string): string[] {
  if (featured.includes(workId)) {
    return featured.filter((id) => id !== workId);
  }
  if (featured.length >= FEATURED_LIMIT) return featured;
  return [...featured, workId];
}

export function countWords(
  works: number,
  followers: number,
  noun = "work",
): string {
  return `${plural(works, noun)} · ${plural(followers, "follower")}`;
}

function plural(count: number, noun: string): string {
  return `${count.toLocaleString("en-US")} ${noun}${count === 1 ? "" : "s"}`;
}
