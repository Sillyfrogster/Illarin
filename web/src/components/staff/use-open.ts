import { usePathname, useSearchParams } from "next/navigation";
import { useCallback } from "react";

// written past the router, which would ask the server for the page before the panel opened
export function useOpen() {
  const pathname = usePathname();
  const open = useSearchParams().get("open") ?? undefined;
  const setOpen = useCallback(
    (id?: string) =>
      window.history.replaceState(
        null,
        "",
        id ? `${pathname}?open=${encodeURIComponent(id)}` : pathname,
      ),
    [pathname],
  );
  const close = useCallback(() => setOpen(), [setOpen]);
  return { close, open, setOpen };
}
