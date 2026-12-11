import Link from "next/link";
import { Suspense } from "react";
import { ConnectionApproval } from "@/components/connect/ConnectionApproval";
import { Shell } from "@/components/layout/Shell";
import { Waiting } from "@/components/ui/waiting";
import { pageMetadata } from "@/lib/site-metadata";

export const metadata = pageMetadata(
  "Link an app",
  "Review what an app is asking for before it reaches your account.",
);

export default function ConnectPage() {
  return (
    <div className="relative isolate overflow-hidden">
      <Shell className="flex min-h-[calc(100svh-var(--header-height))] flex-col justify-center pt-10 pb-16 lg:pt-16">
        <div className="mx-auto w-full max-w-[42rem]">
          <Suspense fallback={<Waiting>Opening…</Waiting>}>
            <ConnectionApproval />
          </Suspense>
          <p className="mt-12 flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-t border-rule pt-5 font-ui text-meta text-mute">
            <span>Remove a linked app anytime in account settings.</span>
            <Link
              className="text-accent hover:underline"
              href="/settings#connected-apps"
            >
              Linked apps
            </Link>
          </p>
        </div>
      </Shell>
    </div>
  );
}
