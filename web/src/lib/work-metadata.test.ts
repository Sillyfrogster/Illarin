import { expect, test } from "bun:test";
import type { WorkDetail } from "./api/query";
import { workMetadata } from "./work-metadata";

const ID = "0f6b7a4c-3d21-4a5e-9c8b-1f2e3d4c5b6a";

function work(over: Partial<WorkDetail> = {}): WorkDetail {
  return {
    id: ID,
    type: "character",
    name: "Christine Novak",
    blurb: "She closes the book on a ribbon.",
    tags: [],
    creator: "mossy.lantern",
    extensionDependencies: [],
    installedAppVersions: [],
    readerApp: null,
    isNsfw: false,
    visibility: "listed",
    lifecycle: "published",
    isOwner: false,
    hasPrivatePrompts: false,
    allowedApps: [],
    eligibleApps: [],
    downloads: [],
    appFormats: [],
    original: null,
    createdAt: "2026-08-13T00:00:00Z",
    blocks: [],
    media: [],
    look: {},
    preview: "/media/aaaa/og/1",
    nsfwPreference: "blurred",
    downloadCount: 0,
    sendCount: 0,
    ...over,
  };
}

test("a draft's name and card stay hidden", () => {
  const metadata = workMetadata(work({ lifecycle: "draft", isOwner: true }));
  expect(metadata.robots).toEqual({ index: false, follow: false });
  expect(JSON.stringify(metadata)).not.toContain("Christine");
  expect(metadata.openGraph).toBeUndefined();
});

test("an unlisted work is not indexed", () => {
  expect(workMetadata(work({ visibility: "unlisted" })).robots).toEqual({
    index: false,
  });
  expect(workMetadata(work()).robots).toBeUndefined();
});

test("an adult work is marked as adult", () => {
  const metadata = workMetadata(work({ isNsfw: true, blurb: "" }));
  expect(metadata.other).toEqual({ rating: "adult" });
  expect(metadata.description).toBe("Character by mossy.lantern, on Illarin.");
});

test("private prompts stay out of metadata", () => {
  const privateText = "metadata-disclosure-canary-1c7ed05b";
  const metadata = workMetadata(
    work({
      type: "preset",
      hasPrivatePrompts: true,
      allowedApps: [{ id: "lumiverse", label: "Lumiverse" }],
      blocks: [
        {
          id: ID,
          definition: "preset_core",
          title: "Prompt",
          titleIsDefault: true,
          position: 0,
          hidden: false,
          layout: "single",
          width: "full",
          allowedLayouts: ["single"],
          required: true,
          hideable: false,
          isEmpty: false,
          elements: [
            {
              id: ID,
              type: "prompt_list",
              role: "prompt_fragments",
              slot: "main",
              label: "Prompt fragments",
              pinned: true,
              fromFile: false,
              isEmpty: false,
              facts: ["1 fragment"],
              content: {
                groups: [],
                fragments: [
                  {
                    id: ID,
                    name: "Private instructions",
                    role: "system",
                    text: privateText,
                    private: true,
                    enabled: true,
                  },
                ],
              },
            },
          ],
        },
      ],
    }),
  );

  expect(JSON.stringify(metadata)).not.toContain(privateText);
  expect(metadata.openGraph?.description).toBe(
    "She closes the book on a ribbon.",
  );
});
