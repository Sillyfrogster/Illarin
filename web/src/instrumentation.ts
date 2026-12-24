import type { Instrumentation } from "next";
import { api } from "@/lib/api/client";

export const onRequestError: Instrumentation.onRequestError = async (
  error,
  request,
) => {
  const { digest, message, name } = error as Error & { digest?: string };
  await api("POST", "/failures", {
    body: { digest, page: request.path, why: `${name}: ${message}` },
  }).catch(() => undefined);
};
