export const onDay = (when: string | Date) =>
  new Date(when).toLocaleDateString("en-US", {
    day: "numeric",
    month: "long",
    timeZone: "UTC",
  });
