"use client";

import { Toast } from "@base-ui/react/toast";
import { Check, TriangleAlert, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn, popupSurface } from "@/lib/cn";

const manager = Toast.createToastManager();

const SAID_MS = 4000;
const UNDO_MS = 8000;
const TROUBLE_MS = 12_000;

type Options = {
  action?: { label: string; onClick: () => void };
  duration?: number;
  id?: string;
  onClose?: () => void;
};

const show =
  (type: "error" | "plain" | "success", usual: number) =>
  (title: string, { action, duration, id, onClose }: Options = {}) =>
    manager.add({
      actionProps: action && {
        children: action.label,
        onClick: action.onClick,
      },
      id,
      onClose,
      priority: type === "error" ? "high" : "low",
      timeout: duration ?? (action ? UNDO_MS : usual),
      title,
      type,
    });

export const toast = Object.assign(show("plain", SAID_MS), {
  dismiss: (id: string) => manager.close(id),
  error: show("error", TROUBLE_MS),
  success: show("success", SAID_MS),
});

export function Toaster() {
  return (
    <Toast.Provider toastManager={manager}>
      <Toast.Portal>
        <Toast.Viewport className="pointer-events-none fixed inset-x-4 bottom-[calc(7rem+env(safe-area-inset-bottom))] z-100 flex flex-col items-center gap-2 outline-none sm:bottom-32">
          <Messages />
        </Toast.Viewport>
      </Toast.Portal>
    </Toast.Provider>
  );
}

function Messages() {
  const { close, toasts } = Toast.useToastManager();
  return toasts.toReversed().map((one) => (
    <Toast.Root
      className={cn(
        popupSurface,
        "toast pointer-events-auto max-w-[min(30rem,100%)] data-limited:hidden",
      )}
      key={one.id}
      swipeDirection={["down", "left", "right"]}
      toast={one}
    >
      <Toast.Content className="flex items-center gap-2.5 py-1.5 pr-1.5 pl-4 text-ui">
        {one.type === "error" ? (
          <TriangleAlert
            aria-hidden="true"
            className="size-4 shrink-0 text-stop"
          />
        ) : one.type === "success" ? (
          <Check aria-hidden="true" className="size-4 shrink-0 text-accent" />
        ) : null}
        <Toast.Title
          className="min-w-0 py-1.5 text-ui [overflow-wrap:anywhere]"
          render={<p />}
        />
        {one.actionProps ? (
          <Button
            className="ml-1 px-3 text-accent hover:text-accent"
            onClick={(event) => {
              one.actionProps?.onClick?.(event);
              close(one.id);
            }}
            variant="ghost"
          >
            {one.actionProps.children}
          </Button>
        ) : (
          <Toast.Close
            aria-label="Close"
            render={<Button size="icon" variant="ghost" />}
          >
            <X aria-hidden="true" />
          </Toast.Close>
        )}
      </Toast.Content>
    </Toast.Root>
  ));
}
