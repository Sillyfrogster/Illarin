import { BROWSER_MUTATION_HEADER } from "@/lib/api/browser-mutation";
import { readUploadOperation, type UploadOperation } from "@/lib/api/query";

const POLL_MS = 400;
const UNREACHABLE =
  "Illarin didn't answer. Check your connection and try again.";

export type Made = NonNullable<UploadOperation["work"]>;
type Sent = { work: Made } | { error: string };

// fetch cannot say how much of a file has gone up, so this uses the older request
function send(
  file: File,
  onSent: (share: number) => void,
): Promise<UploadOperation> {
  const body = new FormData();
  body.append("metadata", JSON.stringify({ confirmed: true }));
  body.append("file", file, file.name);
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open("POST", "/api/v1/works");
    request.setRequestHeader(BROWSER_MUTATION_HEADER, "1");
    request.responseType = "json";
    request.upload.onprogress = (event) => {
      if (event.lengthComputable) onSent(event.loaded / event.total);
    };
    request.onerror = () => reject(new Error(UNREACHABLE));
    request.onload = () => {
      const answer = request.response as
        | (UploadOperation & { error?: string })
        | null;
      if (request.status < 300 && answer) resolve(answer);
      else
        reject(
          new Error(
            answer?.error ??
              (request.status === 413
                ? "That file is larger than Illarin accepts."
                : "This file wasn't uploaded."),
          ),
        );
    };
    request.send(body);
  });
}

// sends one file as a new draft and waits until Illarin has read it
export async function sendFile(
  file: File,
  onSent: (share: number) => void,
): Promise<Sent> {
  try {
    let operation = await send(file, onSent);
    onSent(1);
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
