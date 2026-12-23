import { LEFT_WING, RIGHT_WING } from "./Wings";

const drawn = (paths: string[]) =>
  `url("data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns='http://www.w3.org/2000/svg' viewBox='12 0 418 294'>${paths
      .map((path) => `<path d='${path}'/>`)
      .join("")}</svg>`,
  )}")`;

export const wingMask = drawn([...LEFT_WING, ...RIGHT_WING]);
export const sideMasks = [drawn(LEFT_WING), drawn(RIGHT_WING)];
