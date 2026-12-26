export type Tone = { hue: number; chroma: number };

export const LETTERINGS = {
  plain: { label: "Plain", family: "var(--font-onest)", weight: 600, size: 1 },
  storybook: {
    label: "Storybook",
    family: "var(--font-storybook)",
    weight: 400,
    size: 1,
  },
  elegant: {
    label: "Elegant",
    family: "var(--font-elegant)",
    weight: 500,
    size: 1.18,
  },
  gothic: {
    label: "Gothic",
    family: "var(--font-gothic)",
    weight: 500,
    size: 1.2,
  },
  machine: {
    label: "Machine",
    family: "var(--font-machine)",
    weight: 600,
    size: 0.98,
  },
  pixel: { label: "Pixel", family: "var(--font-pixel)", weight: 500, size: 1 },
  brush: {
    label: "Brush",
    family: "var(--font-brush)",
    weight: 400,
    size: 1.1,
  },
  mincho: {
    label: "Mincho",
    family: "var(--font-mincho)",
    weight: 700,
    size: 0.94,
  },
  pop: { label: "Pop", family: "var(--font-pop)", weight: 400, size: 0.88 },
} as const;

export const BRAND_TONE: Tone = { hue: 293, chroma: 0.17 };
