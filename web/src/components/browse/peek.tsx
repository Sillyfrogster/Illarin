"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import { fetchWork, type WorkDetail } from "@/lib/api/query";

function peekKey(id: string) {
  return ["works", "peek", id] as const;
}

export function usePeek(id: string): WorkDetail | null {
  return (
    useQuery({
      queryKey: peekKey(id),
      queryFn: () => fetchWork(id),
      staleTime: 60_000,
    }).data ?? null
  );
}

/** usePrefetchPeek starts reading a work's detail when the pointer comes near the control that shows it. */
export function usePrefetchPeek() {
  const client = useQueryClient();
  return useCallback(
    (id: string) =>
      void client.prefetchQuery({
        queryKey: peekKey(id),
        queryFn: () => fetchWork(id),
        staleTime: 60_000,
      }),
    [client],
  );
}
