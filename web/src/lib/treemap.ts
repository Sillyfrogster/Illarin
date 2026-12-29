export type Tile = { left: number; top: number; width: number; height: number };

// sizes must run largest first
export function treemap(sizes: number[], aspect: number): Tile[] {
  const total = sizes.reduce((sum, size) => sum + size, 0);
  const areas = sizes.map((size) => (size / total) * aspect);
  const tiles: Tile[] = [];
  let left = 0;
  let top = 0;
  let start = 0;
  while (start < areas.length) {
    const width = aspect - left;
    const height = 1 - top;
    const side = Math.min(width, height);
    let end = start + 1;
    let sum = areas[start];
    while (
      end < areas.length &&
      worst(areas[start], areas[end], sum + areas[end], side) <=
        worst(areas[start], areas[end - 1], sum, side)
    ) {
      sum += areas[end];
      end += 1;
    }
    const depth = sum / side;
    let along = 0;
    for (const area of areas.slice(start, end)) {
      const length = area / depth;
      const box =
        width >= height
          ? { left, top: top + along, width: depth, height: length }
          : { left: left + along, top, width: length, height: depth };
      tiles.push({
        left: (box.left / aspect) * 100,
        top: box.top * 100,
        width: (box.width / aspect) * 100,
        height: box.height * 100,
      });
      along += length;
    }
    if (width >= height) left += depth;
    else top += depth;
    start = end;
  }
  return tiles;
}

function worst(largest: number, smallest: number, sum: number, side: number) {
  return Math.max(
    (side * side * largest) / (sum * sum),
    (sum * sum) / (side * side * smallest),
  );
}

export type Fitted = { tiles: Tile[]; rest?: Tile };

export function fittedTreemap(
  sizes: number[],
  aspect: number,
  least: number,
): Fitted {
  const total = sizes.reduce((sum, size) => sum + size, 0);
  const thin = (tile: Tile) =>
    Math.min((tile.width / 100) * aspect, tile.height / 100) < least;
  const most = sizes.filter(
    (size) => (size / total) * aspect >= least * least,
  ).length;
  for (let count = most; count > 0; count--) {
    const shown = sizes.slice(0, count);
    const joined = total - shown.reduce((sum, size) => sum + size, 0);
    if (joined <= 0) {
      const tiles = treemap(shown, aspect);
      if (!tiles.some(thin)) return { tiles };
      continue;
    }
    const after = shown.filter((size) => size >= joined).length;
    const tiles = treemap(shown.toSpliced(after, 0, joined), aspect);
    const [rest] = tiles.splice(after, 1);
    if (tiles.some(thin)) continue;
    return thin(rest) ? { tiles: treemap(shown, aspect) } : { rest, tiles };
  }
  return { tiles: treemap(sizes.slice(0, 1), aspect) };
}
