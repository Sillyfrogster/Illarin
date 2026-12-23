import { Wings } from "@/components/brand/Wings";
import { cn } from "@/lib/cn";

function Spinner({ className }: { className?: string }) {
  return <Wings className={cn("size-[1.2em]", className)} motion="beat" />;
}

export { Spinner };
