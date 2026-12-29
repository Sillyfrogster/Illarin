import { useCallback, useEffect, useRef, useState } from "react";
import {
  acceptWorkReplacement,
  cancelWorkReplacement,
  fetchWaitingReplacement,
  PromptsMadePublicError,
  type ReplacementDecision,
  readUploadOperation,
  type UploadOperation,
  uploadWorkReplacement,
  type WorkDetail,
} from "@/lib/api/query";
import { useDraftedChanges } from "@/lib/drafted-changes";
import { isFrozen } from "@/lib/takedown";

const POLL_MS = 500;

export type FileStep = {
  apply: (makePublic?: boolean) => void;
  busy: boolean;
  close: () => void;
  decide: (role: string, answer: "keep" | "remove") => void;
  decisions: ReplacementDecision;
  discard: () => void;
  exposed: string[] | null;
  keepPrivate: () => void;
  name: string;
  open: boolean;
  operation: UploadOperation | null;
  review: () => void;
  sent: number;
  take: (file: File) => void;
  trouble: string;
};

// a file sent to replace the work's own, from the moment it is picked until it is used or thrown away
export function useNewFile({
  onApplied,
  settle,
  work,
}: {
  onApplied: () => void;
  settle: () => Promise<boolean>;
  work: WorkDetail;
}): FileStep {
  const candidate = useDraftedChanges();
  const [name, setName] = useState("");
  const [open, setOpen] = useState(false);
  const [operation, setOperation] = useState<UploadOperation | null>(null);
  const [decisions, setDecisions] = useState<ReplacementDecision>({});
  const [exposed, setExposed] = useState<string[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [trouble, setTrouble] = useState("");
  const [sent, setSent] = useState(0);
  const working = useRef(false);

  const { id } = work;
  const frozen = isFrozen(work);
  useEffect(() => {
    if (frozen) return;
    let here = true;
    void fetchWaitingReplacement(id).then((waiting) => {
      if (here && waiting) setOperation((now) => now ?? waiting);
    });
    return () => {
      here = false;
    };
  }, [id, frozen]);

  const reading =
    operation?.status === "pending" || operation?.status === "processing"
      ? operation
      : null;
  useEffect(() => {
    if (!reading) return;
    const timer = setTimeout(() => {
      readUploadOperation(reading.url).then(setOperation, () =>
        setTrouble("Illarin didn't answer. Close this and try again."),
      );
    }, POLL_MS);
    return () => clearTimeout(timer);
  }, [reading]);

  const run = useCallback(async (act: () => Promise<void>) => {
    if (working.current) return;
    working.current = true;
    setBusy(true);
    setTrouble("");
    try {
      await act();
    } catch (error) {
      if (error instanceof PromptsMadePublicError) setExposed(error.prompts);
      else
        setTrouble(
          error instanceof Error
            ? error.message
            : "Illarin didn't answer. Check your connection and try again.",
        );
    } finally {
      working.current = false;
      setBusy(false);
    }
  }, []);

  const clear = () => {
    setOpen(false);
    setOperation(null);
    setDecisions({});
    setExposed(null);
    setTrouble("");
  };

  return {
    apply: (makePublic = false) =>
      void run(async () => {
        if (operation?.status !== "preview") return;
        await acceptWorkReplacement(
          candidate,
          id,
          operation.id,
          decisions,
          makePublic,
        );
        clear();
        onApplied();
      }),
    busy,
    close: () => {
      setOpen(false);
      if (operation?.status === "failed" || (!operation && !busy)) clear();
    },
    decide: (role, answer) =>
      setDecisions((now) => ({ ...now, [role]: answer })),
    decisions,
    discard: () =>
      void run(async () => {
        if (operation?.status === "preview")
          await cancelWorkReplacement(id, operation.id);
        clear();
      }),
    exposed,
    keepPrivate: () => setExposed(null),
    name,
    open,
    operation,
    review: () => setOpen(true),
    sent,
    take: (file) => {
      setName(file.name);
      setSent(0);
      setOpen(true);
      void run(async () => {
        if (!(await settle()))
          throw new Error(
            "Your last change is not saved yet. Try the file again in a moment.",
          );
        if (operation?.status === "preview")
          await cancelWorkReplacement(id, operation.id);
        setOperation(null);
        setDecisions({});
        setOperation(await uploadWorkReplacement(candidate, id, file, setSent));
      });
    },
    trouble,
  };
}
