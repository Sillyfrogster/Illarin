import { acceptCandidateVersion, type Candidate } from "@/lib/drafted-changes";
import { markBrowserMutation } from "./browser-mutation";

const baseUrl =
  typeof window === "undefined"
    ? (process.env.API_URL ?? "http://localhost:8080")
    : "/api";

export type ApiMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

export type ApiOptions = {
  body?: unknown;
  query?: object;
  headers?: HeadersInit;
  signal?: AbortSignal;
  cache?: RequestCache;
  keepalive?: boolean;
  candidate?: Candidate;
  onSent?: (share: number) => void;
};

const candidateWrites = new WeakMap<Candidate, Promise<unknown>>();

/** The typed body when the call succeeded, or the parsed error body when it did not. */
export type ApiResult<T> =
  | { data: T; error?: undefined; response: Response }
  | { data?: undefined; error: unknown; response: Response };

/** Calls one API route and reads its answer, throwing when the API cannot be reached. */
export async function api<T>(
  method: ApiMethod,
  path: string,
  options: ApiOptions = {},
): Promise<ApiResult<T>> {
  if (options.candidate) {
    const candidate = options.candidate;
    const pending = (candidateWrites.get(candidate) ?? Promise.resolve()).then(
      async () => {
        const headers = new Headers(options.headers);
        headers.set("X-Drafted-Changes-Version", String(candidate.version));
        const result = await api<T>(method, path, {
          ...options,
          candidate: undefined,
          headers,
        });
        acceptCandidateVersion(candidate, result.response);
        return result;
      },
    );
    candidateWrites.set(
      candidate,
      pending.catch(() => {}),
    );
    return pending;
  }
  const { body, query, signal, cache, keepalive, onSent } = options;
  const headers = new Headers(options.headers);
  const isForm = body instanceof FormData;
  if (body !== undefined && !isForm && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  markBrowserMutation(method, headers);
  const page = globalThis.location?.pathname;
  if (page) headers.set("X-Illarin-Page", encodeURI(page));

  const address = `${baseUrl}${path}${searchOf(query)}`;
  const response =
    isForm && onSent
      ? await sendForm(method, address, headers, body, onSent)
      : await fetch(address, {
          method,
          headers,
          signal,
          cache,
          keepalive,
          body:
            body === undefined
              ? undefined
              : isForm
                ? body
                : JSON.stringify(body),
        });

  const length = response.headers.get("Content-Length");
  if (response.status === 204 || length === "0") {
    return response.ok
      ? { data: undefined as T, response }
      : { error: undefined, response };
  }
  const text = await response.text();
  if (response.ok) {
    return { data: (text ? JSON.parse(text) : undefined) as T, response };
  }
  try {
    return { error: JSON.parse(text), response };
  } catch {
    return { error: text, response };
  }
}

// fetch cannot report how much of a file has gone up
function sendForm(
  method: ApiMethod,
  address: string,
  headers: Headers,
  body: FormData,
  onSent: (share: number) => void,
): Promise<Response> {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open(method, address);
    headers.forEach((value, name) => {
      request.setRequestHeader(name, value);
    });
    request.upload.onprogress = (event) => {
      if (event.lengthComputable) onSent(event.loaded / event.total);
    };
    request.onerror = () =>
      reject(
        new Error(
          "Illarin didn't answer. Check your connection and try again.",
        ),
      );
    request.onload = () => {
      onSent(1);
      const answered = new Headers();
      for (const line of request.getAllResponseHeaders().trim().split("\r\n")) {
        const split = line.indexOf(":");
        if (split > 0)
          answered.append(line.slice(0, split), line.slice(split + 1).trim());
      }
      resolve(
        new Response(request.responseText, {
          headers: answered,
          status: request.status,
        }),
      );
    };
    request.send(body);
  });
}

function searchOf(query: ApiOptions["query"]): string {
  const search = new URLSearchParams();
  for (const [name, value] of Object.entries(query ?? {})) {
    if (value === undefined || value === null) continue;
    if (Array.isArray(value)) {
      for (const item of value) search.append(name, String(item));
    } else {
      search.append(name, String(value));
    }
  }
  const encoded = search.toString();
  return encoded ? `?${encoded}` : "";
}
