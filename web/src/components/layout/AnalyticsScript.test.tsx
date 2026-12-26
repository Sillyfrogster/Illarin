import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { AnalyticsScript } from "./AnalyticsScript";

test("visit counting sends no query or fragment", () => {
  const markup = renderToStaticMarkup(<AnalyticsScript production />);
  expect(markup).toContain('src="/stats/script.js"');
  expect(markup).toMatch(/data-website-id="[0-9a-f]{8}-[0-9a-f-]{27}"/);
  expect(markup).toContain('data-exclude-search="true"');
  expect(markup).toContain('data-exclude-hash="true"');
});
