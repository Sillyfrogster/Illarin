import type { SiteColor } from "@/lib/api/shapes";

const KEY = "site-color:v1";

// each value is drawn by the matching data-color rule in globals.css
export const SITE_COLORS: { label: string; value: SiteColor }[] = [
  { label: "Violet", value: "violet" },
  { label: "Indigo", value: "indigo" },
  { label: "Blue", value: "blue" },
  { label: "Sky", value: "sky" },
  { label: "Teal", value: "teal" },
  { label: "Green", value: "green" },
  { label: "Olive", value: "olive" },
  { label: "Amber", value: "amber" },
  { label: "Orange", value: "orange" },
  { label: "Red", value: "red" },
  { label: "Rose", value: "rose" },
  { label: "Orchid", value: "orchid" },
];

export const COLOR_BOOTSTRAP_SCRIPT = `try{var c=localStorage.getItem("${KEY}");if(c)document.documentElement.dataset.color=c}catch{}`;

export function showColor(color?: string) {
  const page = document.documentElement;
  if (color && color !== "violet") page.dataset.color = color;
  else page.removeAttribute("data-color");
}

export function showKeptColor() {
  try {
    showColor(localStorage.getItem(KEY) ?? undefined);
  } catch {}
}

export function keepColor(color?: SiteColor) {
  showColor(color);
  try {
    if (color && color !== "violet") localStorage.setItem(KEY, color);
    else localStorage.removeItem(KEY);
  } catch {}
}
