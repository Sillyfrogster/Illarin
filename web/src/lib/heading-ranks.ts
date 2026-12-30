// a skipped heading rank reads as a missing part in a screen reader
export function headingRanks(depths: number[]): number[] {
  const open: number[] = [];
  return depths.map((depth) => {
    while (open.length && open[open.length - 1] >= depth) open.pop();
    return open.push(depth);
  });
}
