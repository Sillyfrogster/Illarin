import type { Metadata } from "next";
import { CARD_SIZE, siteOpenGraph, siteTwitter } from "./site-metadata";

// apps keep a picture by its address, so the address changes with what the picture says
export function stamp(said: unknown): string {
  let sum = 0x811c9dc5;
  for (const letter of JSON.stringify(said)) {
    sum = Math.imul(sum ^ (letter.codePointAt(0) ?? 0), 0x01000193);
  }
  return (sum >>> 0).toString(36);
}

export const pictureAt = (page: string, said: unknown) =>
  `${page}/card.jpg?v=${stamp(said)}`;

type Shared = {
  description: string;
  picture: string;
  title: string;
  type?: "article" | "website";
  url: string;
};

export function sharedMetadata({
  description,
  picture,
  title,
  type = "website",
  url,
}: Shared): Metadata {
  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: {
      ...siteOpenGraph(),
      type,
      title,
      description,
      url,
      images: [{ url: picture, alt: title, type: "image/jpeg", ...CARD_SIZE }],
    },
    twitter: { ...siteTwitter(), title, description, images: [picture] },
  };
}
