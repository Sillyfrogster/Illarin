"use client";

import Link from "next/link";
import { useState } from "react";
import { Doorway } from "@/components/account/Doorway";
import { Button } from "@/components/ui/button";
import type { ManagedConnectedApp } from "@/lib/api/shapes/connect";
import type { HomeWork } from "@/lib/home-works";
import { EVERY_APP } from "@/lib/linkable-apps";
import { LinkPanel } from "./LinkPanel";

export function LinkPage({
  back,
  covers,
  fromSettings = false,
  request,
  returnTo,
}: {
  back?: { href: string; name: string };
  covers: HomeWork[];
  fromSettings?: boolean;
  request?: string;
  returnTo: string;
}) {
  const [linked, setLinked] = useState<ManagedConnectedApp>();
  if (linked) {
    const sends = linked.permissions.includes("work:receive");
    return (
      <Doorway
        covers={covers}
        line={
          sends
            ? `Works you send from Illarin arrive in ${linked.appName}.`
            : `Deliveries are off, so nothing you send reaches ${linked.appName}.`
        }
        mood="carry"
        title={`${linked.appName} is linked`}
      >
        <Button
          render={
            <Link
              href={
                back?.href ??
                (fromSettings ? "/settings#connected-apps" : "/browse")
              }
            />
          }
          className="h-11"
          variant="primary"
        >
          {back
            ? `Back to ${back.name}`
            : fromSettings
              ? "Back to Settings"
              : "Browse works"}
        </Button>
        {fromSettings ? null : (
          <Button
            render={<Link href="/settings#connected-apps" />}
            className="justify-self-center"
            variant="ghost"
          >
            See your linked apps
          </Button>
        )}
      </Doorway>
    );
  }
  return (
    <LinkPanel
      apps={EVERY_APP}
      frame={({ waiting, ...framed }) => (
        <Doorway
          covers={covers}
          mood={waiting ? "carry" : "rest"}
          {...framed}
        />
      )}
      hasCode
      onLinked={setLinked}
      request={request}
      returnTo={returnTo}
    />
  );
}
