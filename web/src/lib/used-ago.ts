export function usedAgo(when?: string | null): string {
  if (!when) return "Not used yet";
  const minutes = Math.round((Date.now() - new Date(when).getTime()) / 60000);
  if (minutes < 60) return "Used within the hour";
  const ago = new Intl.RelativeTimeFormat("en-US", { numeric: "auto" });
  if (minutes < 1440)
    return `Used ${ago.format(-Math.round(minutes / 60), "hour")}`;
  return `Used ${ago.format(-Math.round(minutes / 1440), "day")}`;
}
