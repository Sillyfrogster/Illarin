import { type Refusal, readRefusal } from "@/lib/answer";
import { type ApiMethod, api } from "@/lib/api/client";

export type Trouble = Refusal & { wait?: number };

export type Answer<T> = { data: T; trouble?: undefined } | { trouble: Trouble };

// ask answers with what came back or what went wrong, and never throws
export async function ask<T = void>(
  method: ApiMethod,
  path: string,
  body?: unknown,
): Promise<Answer<T>> {
  try {
    const { data, error, response } = await api<T>(method, path, { body });
    if (response.ok) return { data: data as T };
    const wait = Number(response.headers.get("Retry-After"));
    return { trouble: { ...readRefusal(error), ...(wait ? { wait } : {}) } };
  } catch {
    return {
      trouble: { error: "Can't reach Illarin. Check your connection." },
    };
  }
}
