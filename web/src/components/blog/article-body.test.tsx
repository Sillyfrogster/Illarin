import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { OriginsProvider } from "@/lib/origins";
import { ArticleBody } from "./ArticleBody";

const render = (body: string) =>
  renderToStaticMarkup(
    <OriginsProvider site="https://illarin.test">
      <ArticleBody body={body} media={[]} site="https://illarin.test" />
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

const WORK = "https://illarin.test/a/3b1f0f3e-7f0f-4a53-9a5b-0c8b5b1b8f10/wren";

test("only a work's own address, alone in its paragraph, is shown as the work", () => {
  const html = renderToStaticMarkup(
    <OriginsProvider site="https://illarin.test">
      <ArticleBody
        body={`${WORK}\n\nRead ${WORK} first.\n\n${WORK.replace("illarin.test", "elsewhere.test")}`}
        media={[]}
        showWorks={(ids) => <b>{ids.join()}</b>}
        site="https://illarin.test"
      />
    </OriginsProvider>,
  );
  expect(html.match(/<b>.*?<\/b>/g)).toEqual([
    "<b>3b1f0f3e-7f0f-4a53-9a5b-0c8b5b1b8f10</b>",
  ]);
});
