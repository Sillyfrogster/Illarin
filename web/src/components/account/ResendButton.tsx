"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";

const REST_SECONDS = 30;

// ResendButton rests after a send so a second press can't flood the inbox
export function ResendButton({
  className,
  onSend,
}: {
  className?: string;
  onSend: () => Promise<boolean>;
}) {
  const [left, setLeft] = useState(0);
  const [pending, setPending] = useState(false);
  useEffect(() => {
    if (!left) return;
    const tick = setTimeout(() => setLeft(left - 1), 1000);
    return () => clearTimeout(tick);
  }, [left]);
  return (
    <Button
      className={className}
      disabled={left > 0}
      loading={pending}
      onClick={async () => {
        setPending(true);
        if (await onSend()) setLeft(REST_SECONDS);
        setPending(false);
      }}
    >
      <span className="tabular-nums">
        {left ? `Sent. Again in ${left}s` : "Send it again"}
      </span>
    </Button>
  );
}
