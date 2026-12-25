// every measure is a share of the picture
export type Figure = {
  kind: "cut" | "wings";
  art: string;
  width: number;
  height: number;
  // left, top, right and bottom of what is drawn
  box: [number, number, number, number];
  axis: number;
  // how much the cover cropped off the top, right, bottom and left
  cut: [number, number, number, number];
  // how far the outline reaches, row by row from the top
  left: number[];
  right: number[];
};

export function aspect({ box, height, width }: Figure): number {
  const [left, top, right, bottom] = box;
  return ((width / height) * (right - left)) / (bottom - top);
}
