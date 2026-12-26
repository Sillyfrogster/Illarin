import type { ReactNode } from "react";

// gives phones a smaller copy of the picture inside it
export function PhoneCopy({
  children,
  url,
}: {
  children: ReactNode;
  url?: string;
}) {
  return (
    <picture className="contents">
      {url ? <source media="(max-width: 639px)" srcSet={url} /> : null}
      {children}
    </picture>
  );
}
