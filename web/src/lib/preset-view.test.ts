import { expect, test } from "bun:test";
import type { WorkDetail } from "./api/query";
import { presetView } from "./preset-view";

const prompt = (name: string, text: string, more = {}) => ({
  id: name,
  name,
  text,
  enabled: true,
  ...more,
});

const preset = (fragments: object[]) =>
  presetView({
    name: "Harbor",
    blurb: "",
    media: [],
    blocks: [
      {
        elements: [{ role: "prompt_fragments", content: { fragments } }],
      },
    ],
  } as unknown as WorkDetail);

test("a private prompt is named on the page and its words never are", () => {
  const view = preset([
    prompt("Pacing", "the secret words", { private: true }),
    prompt("Style", "Write short replies that end on a question."),
  ]);
  expect(view.lore.map((one) => one.name)).toEqual(["Pacing", "Style"]);
  expect(JSON.stringify(view)).not.toContain("the secret words");
});
