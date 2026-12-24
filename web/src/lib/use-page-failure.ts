import { useEffect, useState } from "react";
import { api } from "@/lib/api/client";
import type { PageFailureCode } from "@/lib/api/shapes";

// a digest means the server already sent this one in under that code
export function usePageFailure(error: Error & { digest?: string }) {
  const [code, setCode] = useState(error.digest);
  useEffect(() => {
    if (error.digest) return;
    api<PageFailureCode>("POST", "/failures", {
      body: {
        page: window.location.pathname,
        why: `${error.name}: ${error.message}`,
      },
    })
      .then((answer) => setCode(answer.data?.code))
      .catch(() => undefined);
  }, [error]);
  return code ? `Error ${code}` : undefined;
}
