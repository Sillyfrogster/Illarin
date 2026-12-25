"use client";

import {
  type InfiniteData,
  useInfiniteQuery,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { usePathname } from "next/navigation";
import { useEffect, useMemo, useRef } from "react";
import { toast } from "@/components/ui/toast";
import {
  clearNotifications,
  markAllNotificationsRead,
  type NotificationCursor,
  type NotificationList,
  notificationKeys,
  readNotifications,
  readUnreadCount,
  removeNotification,
} from "@/lib/api/notifications";
import { useAuth } from "@/lib/auth";
import { allMarkedRead, removed } from "@/lib/notification-inbox";

const PAGE_SIZE = 20;

type Pages = InfiniteData<NotificationList, NotificationCursor | null>;

export function useUnreadCount(): number {
  const { account } = useAuth();
  const queryClient = useQueryClient();
  const pathname = usePathname();
  const previous = useRef(pathname);
  const handle = account?.handle ?? "";
  const query = useQuery({
    queryKey: notificationKeys.unread(handle),
    queryFn: ({ signal }) => readUnreadCount(signal),
    enabled: Boolean(account),
    staleTime: 0,
    refetchOnWindowFocus: "always",
  });

  useEffect(() => {
    if (previous.current === pathname) return;
    previous.current = pathname;
    if (!handle) return;
    void queryClient.invalidateQueries({
      queryKey: notificationKeys.unread(handle),
    });
  }, [pathname, handle, queryClient]);

  return account ? (query.data ?? 0) : 0;
}

// looking marks everything read, but what was new is shown as new until the menu closes
export function useInbox(
  clearing: boolean,
  setClearing: (clearing: boolean) => void,
) {
  const { account } = useAuth();
  const queryClient = useQueryClient();
  const handle = account?.handle ?? "";
  const key = notificationKeys.inbox(handle);
  const inbox = useInfiniteQuery({
    queryKey: key,
    queryFn: ({ pageParam, signal }) =>
      readNotifications(PAGE_SIZE, pageParam, signal),
    initialPageParam: null as NotificationCursor | null,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    enabled: Boolean(account),
    refetchOnMount: "always",
    refetchOnWindowFocus: false,
    staleTime: Number.POSITIVE_INFINITY,
  });
  const entries = useMemo(
    () => inbox.data?.pages.flatMap((page) => page.items) ?? [],
    [inbox.data],
  );

  const looked = inbox.isFetchedAfterMount && inbox.isSuccess;
  useEffect(() => {
    if (!looked || !handle) return;
    const unread = notificationKeys.unread(handle);
    void markAllNotificationsRead().then(
      () => queryClient.setQueryData<number>(unread, 0),
      () => queryClient.invalidateQueries({ queryKey: unread }),
    );
    return () => {
      const at = new Date().toISOString();
      queryClient.setQueryData<Pages>(
        notificationKeys.inbox(handle),
        (data) =>
          data && {
            ...data,
            pages: data.pages.map((page) => allMarkedRead(page, at)),
          },
      );
    };
  }, [looked, handle, queryClient]);

  function remove(ids: string[]) {
    queryClient.setQueryData<Pages>(
      key,
      (data) =>
        data && {
          ...data,
          pages: data.pages.map((page) => removed(page, ids)),
        },
    );
    void Promise.all(ids.map(removeNotification)).catch(() => {
      toast.error("That message wasn’t removed. Try again.");
      void queryClient.invalidateQueries({ queryKey: key });
    });
  }

  // nothing is deleted until the time to undo it has passed
  function clear() {
    let kept = false;
    setClearing(true);
    toast("Notifications cleared", {
      action: {
        label: "Undo",
        onClick: () => {
          kept = true;
          setClearing(false);
        },
      },
      onClose: () => {
        if (kept) return;
        void clearNotifications()
          .catch(() =>
            toast.error("Your notifications weren’t cleared. Try again."),
          )
          .finally(() => {
            setClearing(false);
            void queryClient.invalidateQueries({
              queryKey: notificationKeys.all,
            });
          });
      },
    });
  }

  return { clear, entries: clearing ? [] : entries, inbox, remove };
}
