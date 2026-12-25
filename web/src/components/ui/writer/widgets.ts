import { type EditorView, WidgetType } from "@codemirror/view";
import type { PhrasingContent, Table as TableNode } from "mdast";
import type { BrowseWork } from "@/lib/api/query";
import { parseMarkdown } from "@/lib/rich-text";
import { workDisplayName } from "@/lib/work-name";
import { type FindPicture, hostOf } from "../written-picture";

export type Copies = Record<string, "copying" | "failed">;

export type PictureActs = {
  copy?: (address: string) => void;
  find: FindPicture;
  idOf: (address: string) => string | undefined;
  open: (at: number) => void;
  works?: {
    idsIn: (text: string) => string[];
    read: (id: string) => Promise<BrowseWork | undefined>;
  };
};

function made<Tag extends keyof HTMLElementTagNameMap>(
  tag: Tag,
  className = "",
  text = "",
) {
  const one = document.createElement(tag);
  one.className = className;
  if (text) one.textContent = text;
  return one;
}

function icon(paths: string[], className: string) {
  const space = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(space, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("class", className);
  svg.setAttribute("aria-hidden", "true");
  for (const path of paths) {
    const line = document.createElementNS(space, "path");
    line.setAttribute("d", path);
    svg.append(line);
  }
  return svg;
}

export class Bullet extends WidgetType {
  constructor(readonly sign: string) {
    super();
  }
  eq(other: Bullet) {
    return other.sign === this.sign;
  }
  toDOM() {
    return made("span", "w-bullet", this.sign);
  }
}

export class Check extends WidgetType {
  constructor(
    readonly done: boolean,
    readonly at: number,
  ) {
    super();
  }
  eq(other: Check) {
    return other.done === this.done && other.at === this.at;
  }
  toDOM(view: EditorView) {
    const wrap = made("span", "w-bullet");
    const box = made("input", "w-check");
    box.type = "checkbox";
    box.checked = this.done;
    box.setAttribute("aria-label", "Done");
    box.addEventListener("change", () =>
      view.dispatch({
        changes: {
          from: this.at + 1,
          insert: this.done ? " " : "x",
          to: this.at + 2,
        },
        userEvent: "input",
      }),
    );
    wrap.append(box);
    return wrap;
  }
  ignoreEvent() {
    return true;
  }
}

export class CalloutIcon extends WidgetType {
  constructor(readonly warns: boolean) {
    super();
  }
  eq(other: CalloutIcon) {
    return other.warns === this.warns;
  }
  toDOM() {
    const box = made("span", "w-callout-icon");
    box.append(
      icon(
        this.warns
          ? [
              "m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3",
              "M12 9v4",
              "M12 17h.01",
            ]
          : [
              "M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20z",
              "M12 16v-4",
              "M12 8h.01",
            ],
        "w-icon",
      ),
    );
    return box;
  }
}

export class Rule extends WidgetType {
  eq() {
    return true;
  }
  toDOM() {
    return made("span", "w-rule");
  }
}

type Shown = { address: string; alone: boolean; alt: string; size: string };

export class Picture extends WidgetType {
  constructor(
    readonly shown: Shown,
    readonly state: Copies[string] | undefined,
    readonly acts?: PictureActs,
  ) {
    super();
  }
  eq(other: Picture) {
    const { address, alone, alt, size } = this.shown;
    return (
      other.state === this.state &&
      other.acts === this.acts &&
      other.shown.address === address &&
      other.shown.alone === alone &&
      other.shown.alt === alt &&
      other.shown.size === size
    );
  }
  toDOM(view: EditorView) {
    const { address, alone, alt, size } = this.shown;
    const id = this.acts?.idOf(address);
    const held = id ? this.acts?.find(id) : undefined;
    const open = (box: HTMLElement) => () =>
      this.acts?.open(view.posAtDOM(box));
    if (held) {
      const box = made("button", alone ? "w-picture" : "w-picture w-small");
      box.type = "button";
      box.setAttribute("aria-label", alt ? `Picture: ${alt}` : "Picture");
      box.addEventListener("click", open(box));
      const image = made("img");
      image.src = held.url;
      image.alt = "";
      if (held.width && held.height) {
        image.width = held.width;
        image.height = held.height;
      }
      if (alone) box.style.width = size || `min(100%, ${held.width || 640}px)`;
      image.addEventListener("load", () => view.requestMeasure());
      box.append(image);
      return box;
    }
    const box = made("span", "w-away");
    const host = hostOf(address);
    const words =
      this.state === "copying"
        ? `Copying a picture from ${host}`
        : this.state === "failed"
          ? `The picture on ${host} couldn’t be copied.`
          : `${alt || "Picture"}${host ? ` on ${host}` : ""}`;
    box.append(made("span", "", words));
    if (this.state === "copying") {
      box.dataset.busy = "";
      return box;
    }
    if (host && this.acts?.copy) {
      const copy = made(
        "button",
        "",
        this.state === "failed" ? "Try again" : "Copy it to Illarin",
      );
      copy.type = "button";
      copy.addEventListener("click", () => this.acts?.copy?.(address));
      box.append(copy);
    }
    return box;
  }
  ignoreEvent() {
    return true;
  }
}

export class Works extends WidgetType {
  constructor(
    readonly ids: string[],
    readonly acts?: PictureActs,
  ) {
    super();
  }
  eq(other: Works) {
    return other.ids.join() === this.ids.join();
  }
  toDOM(view: EditorView) {
    const box = made("div", "w-works");
    for (const id of this.ids) {
      const one = made("div", "w-work");
      const cover = made("span", "w-work-cover");
      const words = made("span", "w-work-words", "Looking it up");
      one.append(cover, words);
      box.append(one);
      void this.acts?.works?.read(id).then((work) => {
        words.textContent = work
          ? workDisplayName(work.name)
          : "Readers can’t see this work, so it’s left out.";
        if (!work) return;
        words.append(made("small", "", `by ${work.creator}`));
        if (!work.cover) return;
        const image = made("img");
        image.alt = "";
        image.src = work.cover.url;
        cover.append(image);
      });
    }
    box.addEventListener("mousedown", (event) => {
      event.preventDefault();
      view.focus();
      view.dispatch({
        selection: {
          anchor: view.state.doc.lineAt(view.posAtDOM(box)).to,
        },
      });
    });
    return box;
  }
  ignoreEvent() {
    return true;
  }
}

function write(box: HTMLElement, nodes: PhrasingContent[]) {
  const TAGS = {
    delete: "del",
    emphasis: "em",
    link: "u",
    strong: "strong",
  } as const;
  for (const node of nodes) {
    if (node.type === "text")
      box.append(node.value.replace(/\s*\\n\s*/g, "\n"));
    else if (node.type === "inlineCode")
      box.append(made("code", "w-ticks", node.value));
    else if (node.type in TAGS && "children" in node) {
      const inner = made(TAGS[node.type as keyof typeof TAGS]);
      write(inner, node.children as PhrasingContent[]);
      box.append(inner);
    }
  }
}

export class Table extends WidgetType {
  constructor(readonly source: string) {
    super();
  }
  eq(other: Table) {
    return other.source === this.source;
  }
  toDOM(view: EditorView) {
    const box = made("div", "w-table");
    const table = made("table");
    const read = parseMarkdown(this.source).children.find(
      (one): one is TableNode => one.type === "table",
    );
    read?.children.forEach((row, index) => {
      const line = made("tr");
      for (const cell of row.children) {
        const one = made(index ? "td" : "th");
        write(one, cell.children);
        line.append(one);
      }
      table.append(line);
    });
    box.append(table);
    box.addEventListener("mousedown", (event) => {
      event.preventDefault();
      const row = (event.target as HTMLElement).closest("tr");
      const at = row ? [...table.rows].indexOf(row) : 0;
      const start = view.state.doc.lineAt(view.posAtDOM(box)).number;
      const line = view.state.doc.line(start + (at ? at + 1 : 0));
      view.focus();
      view.dispatch({ selection: { anchor: line.to } });
    });
    return box;
  }
  ignoreEvent() {
    return true;
  }
}
