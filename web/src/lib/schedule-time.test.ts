import { describe, expect, test } from "bun:test";
import { toInstant } from "./schedule-time";

describe("toInstant", () => {
  test("turns a local date and time into an instant carrying its offset", () => {
    const instant = toInstant("2026-09-09", "09:00");

    expect(instant).not.toBe("");
    expect(new Date(instant).getHours()).toBe(9);
    expect(/[+-]\d{2}:\d{2}$|Z$/.test(instant)).toBe(true);
  });
});
