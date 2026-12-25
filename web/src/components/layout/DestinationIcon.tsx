import {
  type LucideIcon,
  Mail,
  NotebookPen,
  Settings,
  ShieldCheck,
} from "lucide-react";
import type { AccountDestination } from "./destinations";

const icons: Record<AccountDestination["id"], LucideIcon> = {
  settings: Settings,
  posts: NotebookPen,
  staff: ShieldCheck,
  verify: Mail,
};

export function DestinationIcon({ id }: { id: AccountDestination["id"] }) {
  const Icon = icons[id];
  return <Icon aria-hidden="true" className="size-4 shrink-0 text-mute" />;
}
