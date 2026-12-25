"use client";

import { type CSSProperties, Fragment } from "react";
import { Wings } from "@/components/brand/Wings";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { gathered } from "@/lib/notification-inbox";
import { Message } from "./Message";
import { SendAll, updatesIn } from "./SendUpdates";
import { useInbox } from "./use-inbox";

const ARRIVING = 7;

export function NotificationPanel({
  clearing,
  onLeave,
  setClearing,
}: {
  clearing: boolean;
  onLeave: () => void;
  setClearing: (clearing: boolean) => void;
}) {
  const { clear, entries, inbox, remove } = useInbox(clearing, setClearing);
  const messages = gathered(entries);
  const seen = messages.findIndex(([first]) => first.readAt);
  const updates = updatesIn(entries);
  const together = updates.length > 1;
  const now = new Date();

  return (
    <>
      <div className="flex shrink-0 items-center justify-between gap-3 pt-3 pr-3 pb-2 pl-5">
        <h2 className="text-name-s font-semibold tracking-[-0.02em] text-ink">
          Notifications
        </h2>
        {messages.length > 0 ? (
          <Button onClick={clear} size="compact" variant="ghost">
            Clear all
          </Button>
        ) : null}
      </div>
      <div className="message-list min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 pb-7">
        {messages.length > 0 ? (
          <>
            {together ? <SendAll updates={updates} /> : null}
            <ul className="m-0 grid list-none p-0">
              {messages.map((group, place) => (
                <Fragment key={group[0].id}>
                  {place === seen && place > 0 ? (
                    <li className="px-3 pt-4 pb-1.5 text-meta font-medium text-mute">
                      Earlier
                    </li>
                  ) : null}
                  <li
                    className="message group/message"
                    style={
                      { "--n": Math.min(place, ARRIVING) } as CSSProperties
                    }
                  >
                    <Message
                      group={group}
                      now={now}
                      onLeave={onLeave}
                      onRemove={() => remove(group.map((one) => one.id))}
                      together={together}
                    />
                  </li>
                </Fragment>
              ))}
            </ul>
            {inbox.hasNextPage ? (
              <Button
                className="mt-1 w-full"
                loading={inbox.isFetchingNextPage}
                onClick={() => void inbox.fetchNextPage()}
                variant="ghost"
              >
                {inbox.isFetchNextPageError
                  ? "Those didn’t load. Try again"
                  : "Show older"}
              </Button>
            ) : null}
          </>
        ) : inbox.isError && !inbox.data ? (
          <div className="px-6 pt-8 pb-10 text-center" role="alert">
            <p className="text-ui text-ink">Your notifications didn’t load.</p>
            <Button className="mt-4" onClick={() => void inbox.refetch()}>
              Try again
            </Button>
          </div>
        ) : inbox.data ? (
          <div className="grid justify-items-center px-6 pt-8 pb-12 text-center">
            <Wings className="size-20 text-accent/35" motion="open" />
            <p className="mt-5 text-article font-medium text-ink">
              Nothing new
            </p>
            <p className="mt-1 max-w-[34ch] text-ui text-balance text-mute">
              News about your works, and from creators and works you follow,
              shows up here.
            </p>
          </div>
        ) : (
          <ul
            aria-busy="true"
            aria-label="Loading notifications"
            className="m-0 grid list-none p-0"
          >
            {["w-4/5", "w-3/5", "w-2/3", "w-3/4"].map((width) => (
              <li className="flex gap-4 p-3" key={width}>
                <Skeleton className="aspect-3/4 w-13 rounded-chip bg-fill" />
                <span className="grid flex-1 content-start gap-2.5 pt-1">
                  <Skeleton className={`h-3.5 bg-fill ${width}`} />
                  <Skeleton className="h-3 w-2/5 bg-fill" />
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  );
}
