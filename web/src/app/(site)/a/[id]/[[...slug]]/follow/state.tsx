"use client";

import { createContext, type ReactNode, useContext, useState } from "react";
import {
  followWork,
  stopFollowingWork,
  type WorkFollow,
} from "@/lib/api/notifications";
import { useAuth } from "@/lib/auth";

export type WorkFollowing = {
  change: (start: boolean) => Promise<string | undefined>;
  follow: WorkFollow;
  typeName: string;
};

type Changed = { from: WorkFollow | undefined; to: WorkFollow };

const FollowContext = createContext<WorkFollowing | null>(null);

/** Shares the signed-in reader's follow on one work with every control on its page. */
export function WorkFollowProvider({
  workId,
  children,
  initial,
  typeName,
}: {
  workId: string;
  children: ReactNode;
  initial: WorkFollow | undefined;
  typeName: string;
}) {
  const { account } = useAuth();
  const [changed, setChanged] = useState<Changed | null>(null);
  const follow = changed && changed.from === initial ? changed.to : initial;
  const value: WorkFollowing | null =
    follow && account !== null
      ? {
          change: async (start) => {
            try {
              const to = await (start
                ? followWork(workId)
                : stopFollowingWork(workId));
              setChanged({ from: initial, to });
            } catch (error) {
              return error instanceof Error
                ? error.message
                : "That didn’t work. Try again.";
            }
          },
          follow,
          typeName,
        }
      : null;
  return (
    <FollowContext.Provider value={value}>{children}</FollowContext.Provider>
  );
}

/** Whether the reader follows the work, or null for a reader who is signed out or owns it. */
export function useWorkFollowing(): WorkFollowing | null {
  return useContext(FollowContext);
}
