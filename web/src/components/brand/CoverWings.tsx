import { cn } from "@/lib/cn";
import { WING_SHAPE } from "./flight";
import { sideMasks } from "./wing-mask";

export function CoverWings({
  className,
  picture,
  ref,
}: {
  className?: string;
  picture: string;
  ref?: React.Ref<HTMLDivElement>;
}) {
  return (
    <div
      aria-hidden="true"
      className={cn("wings relative", className)}
      data-motion="open"
      ref={ref}
      style={{ aspectRatio: WING_SHAPE }}
    >
      {sideMasks.map((mask, side) => (
        <div
          className="wing absolute inset-0 overflow-hidden bg-action [mask-size:100%_100%]"
          data-side={side ? "right" : "left"}
          key={mask}
          style={{
            maskImage: mask,
            transformOrigin: "50% 54%",
            WebkitMaskImage: mask,
          }}
        >
          {/* biome-ignore lint/performance/noImgElement: The media route already sizes its pictures. */}
          <img
            alt=""
            className={cn(
              "absolute top-0 h-full w-1/2 object-cover object-top",
              side ? "right-0 -scale-x-100" : "left-0",
            )}
            src={picture}
          />
        </div>
      ))}
    </div>
  );
}
