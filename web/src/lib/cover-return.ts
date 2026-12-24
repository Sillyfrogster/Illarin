import { still } from "./still";

const FRESH_MS = 2000;

let left: { at: number; from: DOMRect; id: string } | undefined;

export function leaveCover(id: string, art: HTMLElement | null) {
  const from = art?.getBoundingClientRect();
  if (from) left = { at: Date.now(), from, id };
}

// popstate fires after the router has already removed the page, and the Navigation API fires before
export function onGoingBack(leave: () => void) {
  const { navigation } = window as { navigation?: EventTarget };
  const heard = (event: Event & { navigationType?: string }) => {
    if (event.navigationType === "traverse") leave();
  };
  navigation?.addEventListener("navigate", heard);
  return () => navigation?.removeEventListener("navigate", heard);
}

export const cameBack = () =>
  left !== undefined && Date.now() - left.at < FRESH_MS;

// the browser restores the scroll just before the next frame, so the card is measured only then
export function returnCover(id: string, box: HTMLElement | null) {
  if (!box || left?.id !== id || !cameBack() || still()) return;
  const { from } = left;
  left = { ...left, id: "" };
  box.style.visibility = "hidden";
  requestAnimationFrame(() => {
    box.style.visibility = "";
    const to = box.getBoundingClientRect();
    const seen = ({ bottom, top }: DOMRect) => bottom > 0 && top < innerHeight;
    if (!seen(from) || !seen(to)) return;
    box.dataset.returning = "";
    const back = box.animate(
      [
        {
          transform: `translate(${from.left - to.left}px, ${from.top - to.top}px) scale(${from.width / to.width})`,
          transformOrigin: "0 0",
        },
        { transform: "none", transformOrigin: "0 0" },
      ],
      { duration: 420, easing: "cubic-bezier(0.22, 1, 0.36, 1)" },
    );
    back.onfinish = () => delete box.dataset.returning;
  });
}
