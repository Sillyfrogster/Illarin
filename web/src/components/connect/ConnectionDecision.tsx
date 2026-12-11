"use client";

import { ShieldAlert } from "lucide-react";
import { type ReactNode, useState } from "react";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  type PendingConnection,
  readableExpiry,
} from "@/lib/connection-request";
import type { Permission } from "@/lib/permissions";
import { DeclaredValues } from "./DeclaredValues";
import { PermissionChoices } from "./PermissionChoices";

export type Decision = "approve" | "deny";

export function ConnectionDecision({
  connection,
  deciding,
  onCancel,
  onDecide,
  trouble,
  userCode,
}: {
  connection: PendingConnection;
  deciding: Decision | null;
  onCancel?: () => void;
  onDecide: (decision: Decision, granted: Permission[]) => void;
  trouble: string;
  userCode?: string;
}) {
  const busy = deciding !== null;
  const [granted, setGranted] = useState<Permission[]>([]);
  const receiveUnchecked =
    connection.permissions.includes("work:receive") &&
    !granted.includes("work:receive");

  return (
    <div aria-busy={busy} className="grid gap-8">
      <div>
        <p className="inline-flex items-center gap-2 rounded-control bg-deep px-3 py-1.5 font-ui text-meta text-mute">
          <ShieldAlert
            aria-hidden="true"
            className="size-4 shrink-0"
            strokeWidth={1.7}
          />
          Unverified app
        </p>
        <h2 className="mt-4 font-display text-[clamp(1.7rem,3vw,2.6rem)] leading-[1.05] font-medium tracking-[-0.04em] text-ink [overflow-wrap:anywhere]">
          {connection.appName}
        </h2>
        <dl className="mt-4 flex flex-wrap gap-x-8 gap-y-2 font-ui text-ui">
          <Fact label="Name">
            <span className="[overflow-wrap:anywhere]">{connection.name}</span>
          </Fact>
          {connection.appVersion ? (
            <Fact label="Version">{connection.appVersion}</Fact>
          ) : null}
          <Fact label="Request expires">
            <time dateTime={connection.expiresAt}>
              {readableExpiry(connection.expiresAt)}
            </time>
          </Fact>
        </dl>
      </div>

      {userCode ? (
        <div className="flex items-start gap-4 rounded-plate bg-stop-wash px-5 py-4">
          <ShieldAlert
            aria-hidden="true"
            className="mt-0.5 size-5 shrink-0 text-stop"
            strokeWidth={1.7}
          />
          <p className="font-prose text-ui text-ink">
            <strong className="font-medium">
              Match this code before continuing.
            </strong>{" "}
            Confirm{" "}
            <b className="font-mono tracking-wider text-stop">{userCode}</b> is
            exactly what the app shows. If it differs, decline.
          </p>
        </div>
      ) : null}

      <section aria-labelledby="connect-permissions">
        <h3
          className="font-ui text-ui font-medium text-ink"
          id="connect-permissions"
        >
          Permissions
        </h3>
        <p className="mt-1 font-ui text-meta text-mute">
          Nothing is on until you check it. Change these later in your account
          settings.
        </p>
        <div className="mt-4">
          <PermissionChoices
            disabled={busy}
            granted={granted}
            onChange={setGranted}
            requested={connection.permissions}
          />
        </div>
      </section>

      <p
        className="font-prose text-ui text-mute"
        id="unverified-connect-details"
      >
        The app supplied these names and capabilities; Illarin has not verified
        them. Approve only if you started this request.
      </p>

      {receiveUnchecked ? (
        <p className="font-ui text-meta text-mute">
          Receive is unchecked — check &ldquo;Receive works you send it&rdquo;
          above if you want to send cards to this app.
        </p>
      ) : null}

      {trouble ? <Alert tone="stop">{trouble}</Alert> : null}

      <div
        aria-describedby="unverified-connect-details"
        className="flex flex-wrap items-center gap-3"
      >
        <Button
          disabled={busy}
          loading={deciding === "approve"}
          onClick={() => onDecide("approve", granted)}
          variant="primary"
        >
          {deciding === "approve" ? "Approving" : "Approve"}
        </Button>
        <Button
          disabled={busy}
          loading={deciding === "deny"}
          onClick={() => onDecide("deny", [])}
          variant="secondary"
        >
          {deciding === "deny" ? "Declining" : "Decline"}
        </Button>
        {onCancel && !busy ? (
          <Button onClick={onCancel} variant="ghost">
            Use a different code
          </Button>
        ) : null}
      </div>

      <Accordion
        className="border-t border-rule pt-3"
        collapsible
        type="single"
      >
        <AccordionItem value="capabilities">
          <AccordionTrigger>Capabilities</AccordionTrigger>
          <AccordionContent className="pt-4 pb-2">
            <p className="font-ui text-meta text-mute">
              Self-reported technical details. They never grant permission.
            </p>
            <dl className="mt-4 grid gap-4 sm:grid-cols-3">
              <DeclaredValues
                label="Accepted formats"
                values={connection.acceptedFormats}
              />
              <DeclaredValues
                label="Capabilities"
                values={connection.capabilities}
              />
              <div>
                <dt className="font-ui text-meta text-mute">Protocol</dt>
                <dd className="mt-1 font-ui text-ui text-ink">
                  Version {connection.protocolVersion}
                </dd>
              </div>
            </dl>
          </AccordionContent>
        </AccordionItem>
      </Accordion>
    </div>
  );
}

function Fact({ children, label }: { children: ReactNode; label: string }) {
  return (
    <div className="min-w-0">
      <dt className="font-ui text-meta text-mute">{label}</dt>
      <dd className="mt-0.5 font-ui text-ui text-ink">{children}</dd>
    </div>
  );
}
