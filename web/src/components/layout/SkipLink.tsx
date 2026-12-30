export function SkipLink() {
  return (
    <a
      className="sr-only rounded-control bg-plane text-ui text-ink shadow-popover focus:not-sr-only focus:absolute focus:top-3 focus:left-3 focus:z-90 focus:p-4"
      href="#main-content"
    >
      Skip to content
    </a>
  );
}
