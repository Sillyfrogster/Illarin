import { expect, test } from "bun:test";
import type { WorkDetail } from "./api/query";
import { presetView } from "./preset-view";
import { type Drawn, drawReplies, type Written } from "./replies";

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

test("a main prompt is kept and the app's own places are not", () => {
  const view = preset([
    prompt("Main", "You narrate a harbor town.", { marker: "main" }),
    prompt("Chat history", "", { marker: "chatHistory" }),
  ]);
  expect(view.lore.map((one) => one.name)).toEqual(["Main"]);
});

test("prompts that answer one question become one choice", () => {
  const view = preset([
    prompt("Core", "You narrate a harbor town."),
    prompt("POV: First person", "Write as I."),
    prompt("POV: Third person", "Write as they.", { enabled: false }),
  ]);
  const [pov] = view.choices;
  expect(pov.one).toBe(true);
  expect(pov.options.map(({ name, on }) => [name, on])).toEqual([
    ["First person", true],
    ["Third person", false],
  ]);
});

function drawn(prompts: string[], find: string): Drawn[] {
  const found: Drawn[] = [];
  const written: Written = {
    prompts,
    scripts: [
      {
        id: "card",
        name: "Card",
        script: { enabled: true, find, replace: "<div><b>Mood</b>$1</div>" },
      },
    ],
  };
  drawReplies(written, (one) => found.push(one));
  return found;
}

test("a panel is drawn from the passage that shows the model its shape", () => {
  const find = "/<mood>([\\s\\S]*?)<\\/mood>/g";
  const [card] = drawn(["End with:\n<mood>two words</mood>"], find);
  expect(card.html).toBe("<div><b>Mood</b>two words</div>");
  expect(drawn(["Never write <mood>two words</mood>."], find)).toEqual([]);
});

test("a pattern that cannot be read is passed over", () => {
  expect(drawn(["<mood>two words</mood>"], "/<mood>(/g")).toEqual([]);
});
