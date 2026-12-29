import {
  readUploadOperation,
  type UploadOperation,
  uploadWork,
} from "@/lib/api/query";

const POLL_MS = 400;
const UNREACHABLE =
  "Illarin didn't answer. Check your connection and try again.";

export type Made = NonNullable<UploadOperation["work"]>;
type Sent = { work: Made } | { error: string };

// sends one file as a new draft and waits until Illarin has read it
export async function sendFile(
  file: File,
  onSent: (share: number) => void,
): Promise<Sent> {
  try {
    let operation = await uploadWork(file, onSent);
    while (
      operation.status === "pending" ||
      operation.status === "processing"
    ) {
      await new Promise((wake) => setTimeout(wake, POLL_MS));
      operation = await readUploadOperation(operation.url);
    }
    return operation.work
      ? { work: operation.work }
      : {
          error: operation.failure?.message ?? "This file can't be opened.",
        };
  } catch (error) {
    return { error: error instanceof Error ? error.message : UNREACHABLE };
  }
}
