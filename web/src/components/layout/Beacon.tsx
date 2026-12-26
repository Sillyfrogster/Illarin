"use client";

import { useEffect } from "react";
import { api } from "@/lib/api/client";

// tells the API a reader opened a page, which counts once per reader per day
export function Beacon({
  path,
}: {
  path: "/v1/visits" | `/v1/works/${string}/views`;
}) {
  useEffect(() => {
    api("POST", path).catch(() => {});
  }, [path]);
  return null;
}
