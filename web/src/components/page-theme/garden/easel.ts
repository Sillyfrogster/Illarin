import { type Canvas, type Owner, Paint } from "./paint";

export type Easel = {
  paint: Promise<Paint>;
  show: (paint: Paint) => void;
  leave: (paint: Paint, who: Owner) => void;
};

// chrome lets a worker hold four of these, so beds share one. firefox has no limit but shares slowly
const SHARED =
  typeof document === "undefined" && !navigator.userAgent.includes("Firefox");

let common: Promise<Paint> | undefined;

export function blank(): Canvas {
  if (typeof OffscreenCanvas !== "undefined") return new OffscreenCanvas(4, 4);
  return document.createElement("canvas");
}

export function easel(bed?: Canvas): Easel {
  if (!SHARED)
    return {
      leave: (paint) => paint.end(),
      paint: Paint.on(bed ?? blank()),
      show: () => {},
    };
  common ??= Paint.on(blank());
  const hand = bed?.getContext("bitmaprenderer") as
    | ImageBitmapRenderingContext
    | undefined;
  return {
    leave: (paint, who) => paint.need(who),
    paint: common,
    show: ({ canvas }) =>
      hand?.transferFromImageBitmap(
        (canvas as OffscreenCanvas).transferToImageBitmap(),
      ),
  };
}
