import { expect, test } from "bun:test";
import { readKept } from "./page-theme";

test("a kept look still says which picture each greeting has", () => {
  const greetings = { "greeting-id": "picture-id" };
  expect(readKept({ greetings }).greetings).toEqual(greetings);
});
