import { expect, test } from "bun:test";
import { buildRobots } from "./robots";

const robots = buildRobots("https://illarin.com");
const rules = Array.isArray(robots.rules) ? robots.rules[0] : robots.rules;
const disallowed = [rules.disallow ?? []].flat();

test("crawlers stay off private pages", () => {
  for (const path of [
    "/settings",
    "/welcome",
    "/upload",
    "/sign-in",
    "/sign-up",
    "/verify-email",
    "/forgot-password",
    "/reset-password",
  ]) {
    expect(disallowed).toContain(path);
  }
});
