import type { BrowseType } from "./api/query";

const GENRES = new Set([
  "action",
  "adventure",
  "comedy",
  "cyberpunk",
  "dark fantasy",
  "drama",
  "dystopian",
  "fantasy",
  "historical",
  "horror",
  "isekai",
  "military",
  "mystery",
  "mythology",
  "post-apocalyptic",
  "psychological",
  "romance",
  "school",
  "sci-fi",
  "slice of life",
  "steampunk",
  "superhero",
  "supernatural",
  "thriller",
  "tragedy",
  "urban fantasy",
  "western",
]);

const GENDERS = ["female", "male", "non-binary", "nonbinary", "trans"];

export type TagGroup = { name: string; tags: string[] };

export function tagGroups(
  tags: string[],
  type: BrowseType | undefined,
): TagGroup[] {
  const genders = type === "character" ? GENDERS : [];
  const genre = tags.filter((tag) => GENRES.has(tag)).sort();
  const gender = genders.filter((tag) => tags.includes(tag));
  const rest = tags.filter(
    (tag) => !genre.includes(tag) && !gender.includes(tag),
  );
  return [
    { name: "Genre", tags: genre },
    { name: "Gender", tags: gender },
    { name: "Tags", tags: rest },
  ];
}
