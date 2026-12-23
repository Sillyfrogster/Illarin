const UNSAFE =
  "script,meta,base,link,iframe,frame,object,embed,form,button,textarea,select,img,video,audio,source,picture,input:not([type=radio],[type=checkbox])";
const BLOCK =
  /^(DIV|DETAILS|TABLE|SECTION|ARTICLE|ASIDE|HEADER|FOOTER|UL|OL|PRE|P|HR|H[1-6]|BLOCKQUOTE|STYLE|CENTER|SVG)$/i;

const FEW = 6;
const PAGE = `<!doctype html><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:"><style>html{color-scheme:dark}body{margin:0;padding:24px;color:#e6e6ea;background:#101012;font:16px/1.65 system-ui,sans-serif;overflow-wrap:anywhere}p{margin:0 0 1em}p:last-child{margin-bottom:0}</style>`;

// sentences between the panels keep their paragraphs and emphasis, the way a chat shows them
function paragraphs(body: HTMLElement) {
  const page = body.ownerDocument;
  let line: HTMLParagraphElement | undefined;
  const add = (node: Node) => {
    if (!line) {
      line = page.createElement("p");
      body.insertBefore(line, node.parentNode === body ? node : null);
    }
    line.append(node);
  };
  for (const node of [...body.childNodes]) {
    if (node.nodeType === Node.TEXT_NODE) {
      const parts = (node.textContent ?? "").split(/\n\s*\n/);
      const after = node.nextSibling;
      node.remove();
      parts.forEach((part, at) => {
        if (at) line = undefined;
        if (!part.trim()) return;
        if (!line) {
          line = page.createElement("p");
          body.insertBefore(line, after);
        }
        for (const [index, said] of part
          .split(/\*{1,2}([^*]+)\*{1,2}/)
          .entries()) {
          if (index % 2) {
            const strong = page.createElement("em");
            strong.textContent = said;
            line.append(strong);
          } else line.append(said);
        }
      });
    } else if (node instanceof Element && BLOCK.test(node.tagName))
      line = undefined;
    else add(node);
  }
}

// creators' panels come from strangers: no code, no forms, and nothing fetched from anywhere
export function sealed(html: string): string {
  const { body, head } = new DOMParser().parseFromString(html, "text/html");
  for (const one of [head, body])
    for (const bad of one.querySelectorAll(UNSAFE)) bad.remove();
  for (const one of body.querySelectorAll("*"))
    for (const { name } of [...one.attributes])
      if (/^on|href$|^src|^action$|^ping$/i.test(name))
        one.removeAttribute(name);
  const folds = body.querySelectorAll("details");
  for (const one of folds)
    if (folds.length < FEW || !one.parentElement?.closest("details"))
      one.open = true;
  paragraphs(body);
  return PAGE + head.innerHTML + body.innerHTML;
}
