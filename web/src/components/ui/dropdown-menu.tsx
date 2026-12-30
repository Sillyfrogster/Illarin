"use client";

import { Menu as Base } from "@base-ui/react/menu";
import { Check } from "lucide-react";
import Link from "next/link";
import type { ComponentProps } from "react";
import { usePopupDress } from "@/components/ui/popup-dress";
import { cn, popupRow, popupSurface } from "@/lib/cn";

/** DropdownMenu is a menu of actions or choices that never locks the page behind it. */
function DropdownMenu(props: ComponentProps<typeof Base.Root>) {
  return <Base.Root modal={false} {...props} />;
}

const DropdownMenuTrigger = Base.Trigger;
const DropdownMenuRadioGroup = Base.RadioGroup;

/** DropdownMenuContent is the menu's plane, flipping to whichever side of its trigger has room. */
function DropdownMenuContent({
  align = "start",
  className,
  ...props
}: ComponentProps<typeof Base.Popup> &
  Pick<ComponentProps<typeof Base.Positioner>, "align">) {
  const dress = usePopupDress();
  return (
    <Base.Portal>
      <Base.Positioner
        align={align}
        className="z-90"
        collisionPadding={16}
        sideOffset={6}
        style={dress}
      >
        <Base.Popup
          className={cn(
            popupSurface,
            "popup-list",
            "flex max-h-[min(30rem,var(--available-height))] w-max max-w-[calc(100vw-2rem)] min-w-[max(12rem,var(--anchor-width))] flex-col overflow-y-auto p-1.5 select-none",
            className,
          )}
          {...props}
        />
      </Base.Positioner>
    </Base.Portal>
  );
}

function DropdownMenuItem({
  className,
  ...props
}: ComponentProps<typeof Base.Item> & { className?: string }) {
  return <Base.Item className={cn(popupRow, className)} {...props} />;
}

function DropdownMenuLink({
  className,
  href,
  ...props
}: ComponentProps<"a"> & { href: string }) {
  return (
    <Base.LinkItem
      className={cn(popupRow, "aria-[current=page]:text-accent", className)}
      closeOnClick
      render={<Link href={href} />}
      {...props}
    />
  );
}

function DropdownMenuRadioItem({
  className,
  children,
  ...props
}: ComponentProps<typeof Base.RadioItem> & { className?: string }) {
  return (
    <Base.RadioItem
      className={cn(popupRow, "data-checked:font-medium", className)}
      closeOnClick
      {...props}
    >
      {children}
      <Base.RadioItemIndicator className="ml-auto flex pl-4 text-accent">
        <Check aria-hidden="true" />
      </Base.RadioItemIndicator>
    </Base.RadioItem>
  );
}

// picking one leaves the menu open, since several can be on together
function DropdownMenuCheckboxItem({
  children,
  ...props
}: ComponentProps<typeof Base.CheckboxItem>) {
  return (
    <Base.CheckboxItem className={cn(popupRow, "group/box")} {...props}>
      <span className="grid size-4.5 shrink-0 place-items-center rounded-[5px] bg-ink/14 text-on-accent transition-colors duration-120 group-data-checked/box:bg-action">
        <Base.CheckboxItemIndicator>
          <Check aria-hidden="true" className="size-3! stroke-[3.5]" />
        </Base.CheckboxItemIndicator>
      </span>
      {children}
    </Base.CheckboxItem>
  );
}

function DropdownMenuLabel({ className, ...props }: ComponentProps<"div">) {
  return (
    <div
      className={cn(
        "px-2.5 pt-1.5 pb-1.5 text-meta font-medium text-mute",
        className,
      )}
      {...props}
    />
  );
}

function DropdownMenuSeparator() {
  return <Base.Separator className="-mx-1.5 my-1.5 h-px shrink-0 bg-rule" />;
}

export {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuLink,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
};
