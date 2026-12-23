import type { PlaceKind } from "@/lib/extension-view";

const LINES = [
  [92, 78, 40],
  [66, 30],
  [96, 88, 72, 24],
];

export function Sketch({
  kinds,
  over,
}: {
  kinds: PlaceKind[];
  over?: PlaceKind;
}) {
  const lit = (kind: PlaceKind) => ({
    "data-lit": kinds.includes(kind) || undefined,
    "data-dim": (over && over !== kind) || undefined,
  });
  const drawer = kinds.includes("drawer");
  return (
    <div aria-hidden="true" className="sketch" {...lit("layer")}>
      {kinds.includes("dock") ? (
        <div className="sketch-dock" {...lit("dock")} />
      ) : null}
      <div className="sketch-chat">
        <div className="sketch-messages">
          {LINES.map((widths, at) => (
            <div className="sketch-message" key={widths.join()}>
              <i />
              <div>
                {widths.map((width) => (
                  <b key={width} style={{ width: `${width - at * 2}%` }} />
                ))}
              </div>
            </div>
          ))}
        </div>
        {kinds.includes("extras") ? (
          <div className="sketch-menu">
            <b />
            <b {...lit("extras")} />
            <b />
          </div>
        ) : null}
        <div className="sketch-box">
          <i {...lit("extras")} />
          <b />
          <i />
        </div>
      </div>
      <div className="sketch-rail">
        {[0, 1, 2, 3, 4, 5, 6].map((one) => (
          <i key={one} {...(one === 2 && drawer ? lit("drawer") : {})} />
        ))}
      </div>
      {drawer ? (
        <div className="sketch-panel" {...lit("drawer")}>
          <b style={{ width: "46%" }} />
          <u />
          <b style={{ width: "88%" }} />
          <b style={{ width: "72%" }} />
          <u />
          <b style={{ width: "60%" }} />
        </div>
      ) : null}
      {kinds.includes("widget") ? (
        <div className="sketch-widget" {...lit("widget")} />
      ) : null}
    </div>
  );
}
