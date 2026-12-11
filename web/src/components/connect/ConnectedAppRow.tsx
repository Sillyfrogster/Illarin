"use client";

import { Plug } from "lucide-react";
import { useState } from "react";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Item } from "@/components/ui/item";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/cn";
import {
  installedHere,
  isUnusedApp,
  type ManagedConnectedApp,
  seenAt,
} from "@/lib/connected-app-standing";
import { readableDate } from "@/lib/dates";
import {
  describePermission,
  PERMISSION_ORDER,
  type Permission,
  withPermission,
} from "@/lib/permissions";
import { DeclaredValues } from "./DeclaredValues";

export function ConnectedAppRow({
  app,
  busy,
  onPermissions,
  onRemove,
  removing,
}: {
  app: ManagedConnectedApp;
  busy: boolean;
  onPermissions: (granted: Permission[]) => void;
  onRemove: () => void;
  removing: boolean;
}) {
  const [confirming, setConfirming] = useState(false);
  const unused = isUnusedApp(app);
  const canReceive = app.permissions.includes("work:receive");
  const library = installedHere(app);
  const confirmationId = `remove-${app.id}`;

  return (
    <Item className="px-5 py-5">
      <div className="flex flex-wrap items-start gap-x-5 gap-y-4">
        <span
          className={cn(
            "grid size-11 shrink-0 place-items-center rounded-control",
            canReceive ? "bg-accent-wash text-accent" : "bg-deep text-mute",
          )}
        >
          <Plug aria-hidden="true" className="size-5" strokeWidth={1.5} />
        </span>

        <div className="min-w-0 flex-1 basis-64">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-ui text-ui font-medium text-ink [overflow-wrap:anywhere]">
              {app.appName}
            </h3>
            <span className="font-ui text-ui text-mute [overflow-wrap:anywhere]">
              {app.name}
            </span>
            {unused ? <Badge tone="quiet">Unused</Badge> : null}
          </div>
          <p className="mt-1 font-ui text-meta text-mute">
            Linked {readableDate(app.connectedAt)} · {seenAt(app)}
          </p>
          {library ? (
            <p className="font-ui text-meta text-mute">{library}</p>
          ) : null}
          <div className="mt-3 grid max-w-[60ch] gap-1">
            {PERMISSION_ORDER.map((permission) => {
              const copy = describePermission(permission);
              const on = app.permissions.includes(permission);
              return (
                <Switch
                  checked={on}
                  disabled={busy}
                  hint={copy.detail}
                  key={permission}
                  label={copy.title}
                  onCheckedChange={(next) =>
                    onPermissions(
                      withPermission(app.permissions, permission, next),
                    )
                  }
                />
              );
            })}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {confirming ? (
            <p
              className="basis-full font-ui text-meta text-mute sm:basis-auto"
              id={confirmationId}
            >
              This linked app will lose access to your account.
            </p>
          ) : null}
          <Button
            aria-describedby={confirming ? confirmationId : undefined}
            aria-expanded={confirming}
            disabled={busy && !removing}
            loading={removing}
            onClick={() => {
              if (confirming) onRemove();
              else setConfirming(true);
            }}
            variant={confirming ? "stop" : "secondary"}
          >
            {removing ? "Removing" : confirming ? "Remove app" : "Remove"}
          </Button>
          {confirming ? (
            <Button
              disabled={busy}
              onClick={() => setConfirming(false)}
              variant="ghost"
            >
              Cancel
            </Button>
          ) : null}
        </div>
      </div>

      <Accordion className="mt-3" collapsible type="single">
        <AccordionItem value="capabilities">
          <AccordionTrigger>Capabilities</AccordionTrigger>
          <AccordionContent>
            <dl className="grid gap-4 pt-3 pb-1 sm:grid-cols-3">
              {app.appVersion ? (
                <DeclaredValues label="Version" values={[app.appVersion]} />
              ) : null}
              <DeclaredValues label="Formats" values={app.acceptedFormats} />
              <DeclaredValues label="Capabilities" values={app.capabilities} />
              {app.protocolVersion !== null ? (
                <DeclaredValues
                  label="Protocol"
                  values={[`Version ${app.protocolVersion}`]}
                />
              ) : null}
              <div className="sm:col-span-3">
                <dt className="font-ui text-meta text-mute">
                  Refresh credential
                </dt>
                <dd className="mt-1 font-mono text-meta text-ink">
                  {app.prefix}
                </dd>
              </div>
            </dl>
            <p className="pb-1 font-ui text-meta text-mute">
              Self-reported compatibility, not permission.
            </p>
          </AccordionContent>
        </AccordionItem>
      </Accordion>
    </Item>
  );
}
