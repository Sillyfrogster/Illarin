import { expect, test } from "bun:test";
import { permissionChoices, permissionRisks } from "./extension-permissions";

test("a permission that reaches the computer is never shown as already on", () => {
  const asked = [
    "native_execution",
    "screen_capture",
    "screen_recording",
    "system_audio",
    "unsafe_eval",
  ];
  const [computer] = permissionChoices(asked);
  expect(computer.options.map((one) => one.id)).toEqual(asked);
  expect(computer.options.some((one) => one.on)).toBe(false);
  expect(permissionRisks(asked)).toHaveLength(asked.length);
});

test("a permission Illarin does not know is still listed", () => {
  const rows = permissionChoices(["chats", "time_travel"]);
  expect(rows.flatMap((row) => row.options.map((one) => one.id))).toEqual([
    "chats",
    "time_travel",
  ]);
});
