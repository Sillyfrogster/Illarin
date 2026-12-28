import { useEffect } from "react";

type Leaving = Event & {
  destination: { sameDocument: boolean; url: string };
  navigationType: string;
};

let guarded = false;

const elsewhere = (address: string) =>
  new URL(address, location.href).pathname !== location.pathname;

// browsers only ask before a full page load, not when a link is routed
export function useLeaveWarning(unsaved: boolean) {
  useEffect(() => {
    if (!unsaved) return;
    guarded = true;
    const { navigation } = window as { navigation?: EventTarget };
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    const loadFully = (event: MouseEvent) => {
      const link = (event.target as Element).closest?.("a");
      if (link && elsewhere(link.href)) event.stopPropagation();
    };
    const goBack = (event: Event) => {
      const { cancelable, destination, navigationType } = event as Leaving;
      if (navigationType !== "traverse" || !destination.sameDocument) return;
      if (!cancelable || !elsewhere(destination.url)) return;
      if (!confirm("Leave without saving your changes?"))
        event.preventDefault();
    };
    addEventListener("beforeunload", warn);
    addEventListener("click", loadFully, true);
    navigation?.addEventListener("navigate", goBack);
    return () => {
      guarded = false;
      removeEventListener("beforeunload", warn);
      removeEventListener("click", loadFully, true);
      navigation?.removeEventListener("navigate", goBack);
    };
  }, [unsaved]);
}

// a full load makes the browser ask about unsaved changes
export function goTo(router: { push: (href: string) => void }, href: string) {
  if (guarded && elsewhere(href)) location.assign(href);
  else router.push(href);
}
