import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { OriginsProvider } from "@/lib/origins";
import { ArticleBody } from "./ArticleBody";

const render = (body: string) =>
  renderToStaticMarkup(
    <OriginsProvider site="https://illarin.test">
      <ArticleBody body={body} media={[]} />
    </OriginsProvider>,
  );

test("a post never becomes markup or an unsafe link", () => {
  const html = render(
    "<script>alert(1)</script>\n\n[Run it](javascript:alert(1))\n\n```html\n<img onerror=alert(1)>\n```",
  );
  expect(html).not.toContain("<script");
  expect(html).not.toContain("<img");
  expect(html).not.toContain("javascript:");
  expect(html).toContain("Run it");
});

test("a picture on another site is never loaded for a reader", () => {
  const html = render("![A harbor](https://pictures.example/a.png)");
  expect(html).not.toContain("<img");
  expect(html).toContain("A harbor");
});
