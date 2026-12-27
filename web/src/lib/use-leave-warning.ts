import { useEffect } from "react";

// browsers only ask before a full page load, not when a link is routed
export function useLeaveWarning(unsaved: boolean) {
  useEffect(() => {
    if (!unsaved) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    const loadFully = (event: MouseEvent) => {
      const link = (event.target as Element).closest?.("a");
      if (link && link.pathname !== location.pathname) event.stopPropagation();
    };
    addEventListener("beforeunload", warn);
    addEventListener("click", loadFully, true);
    return () => {
      removeEventListener("beforeunload", warn);
      removeEventListener("click", loadFully, true);
    };
  }, [unsaved]);
}
