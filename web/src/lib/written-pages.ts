import { readFile } from "node:fs/promises";
import path from "node:path";
import { cache } from "react";

type WrittenPage = { description: string; slug: string; title: string };

export const DOCS: WrittenPage[] = [
  {
    slug: "app-integration",
    title: "Link an app to Illarin",
    description:
      "How an app links to someone’s account, receives works and reports its library.",
  },
  {
    slug: "extension-publishing",
    title: "Publish an extension from GitHub",
    description:
      "How Illarin follows a repository and publishes each release as a new version.",
  },
];

export const LEGAL: WrittenPage[] = [
  {
    slug: "terms",
    title: "Terms",
    description: "What you and Illarin agree to when you use it.",
  },
  {
    slug: "privacy",
    title: "Privacy",
    description: "What Illarin keeps about you, why, and for how long.",
  },
  {
    slug: "acceptable-use",
    title: "Acceptable use",
    description: "What you can and can’t put on Illarin.",
  },
  {
    slug: "dmca",
    title: "Copyright and takedowns",
    description: "How to have something taken down from Illarin.",
  },
];

export const LEGAL_EFFECTIVE_DATE = "September 22, 2026";

export const readDoc = cache((slug: string) =>
  readFile(path.join(process.cwd(), "src/content/docs", `${slug}.md`), "utf8"),
);

export const readLegal = cache((slug: string) =>
  readFile(path.join(process.cwd(), "src/content/legal", `${slug}.md`), "utf8"),
);
