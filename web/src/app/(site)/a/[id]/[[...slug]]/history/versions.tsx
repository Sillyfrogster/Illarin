"use client";

import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { fetchWorkUpdates, type RecordedVersion } from "@/lib/api/query";

export type Versions =
  | { state: "unread" }
  | { state: "reading" }
  | { state: "read"; versions: RecordedVersion[] }
  | { state: "refused" };

type Shared = {
  versions: Versions;
  readVersions: () => Promise<void>;
  viewing: RecordedVersion | null;
  view: (version: RecordedVersion | null) => void;
};

const VersionsContext = createContext<Shared | null>(null);

// the version line, the full history and the download button all follow the version chosen here
export function VersionsProvider({
  children,
  workId,
  recorded,
}: {
  children: ReactNode;
  workId: string;
  recorded: boolean;
}) {
  const [versions, setVersions] = useState<Versions>({ state: "unread" });
  const [viewing, view] = useState<RecordedVersion | null>(null);

  const readVersions = useCallback(async () => {
    setVersions({ state: "reading" });
    const items = await fetchWorkUpdates(workId);
    setVersions(
      items ? { state: "read", versions: items } : { state: "refused" },
    );
  }, [workId]);

  useEffect(() => {
    if (recorded) void readVersions();
  }, [recorded, readVersions]);

  const shared = useMemo(
    () => ({ versions, readVersions, viewing, view }),
    [versions, readVersions, viewing],
  );
  return (
    <VersionsContext.Provider value={shared}>
      {children}
    </VersionsContext.Provider>
  );
}

export function useVersions(): Shared {
  const shared = useContext(VersionsContext);
  if (!shared) throw new Error("useVersions needs a VersionsProvider above it");
  return shared;
}
