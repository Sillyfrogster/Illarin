"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { type FormEvent, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  readPerson,
  readTeam,
  type StaffRole,
  sendRole,
  sendRoleRemoved,
  type TeamMember,
} from "@/lib/api/staff";
import { useAuth } from "@/lib/auth";
import { Alerts } from "./Alerts";
import { useHeld } from "./held";
import { Face, onDate, Panel, Table, Tag, Waiting } from "./parts";

const ROLES: Record<StaffRole, { a: string; label: string }> = {
  admin: { a: "an admin", label: "Admin" },
  moderator: { a: "a moderator", label: "Moderator" },
};

export function Team() {
  const { owner } = useAuth();
  const { hold, isHeld } = useHeld();
  const [joining, setJoining] = useState<TeamMember>();
  const { data, error, refetch } = useQuery({
    queryFn: ({ signal }) => readTeam(signal),
    queryKey: ["staff", "team"],
  });
  if (!data) return <Waiting error={error} retry={refetch} />;
  const members = data.members.filter((one) => !isHeld(`team ${one.handle}`));
  if (joining && isHeld(`team ${joining.handle}`)) members.push(joining);

  function add(one: TeamMember, role: StaffRole) {
    const next = { ...one, role };
    setJoining(next);
    hold({
      about: `team ${one.handle}`,
      said: `${one.handle} is ${ROLES[role].a}.`,
      send: async () => {
        const sent = await sendRole(one.handle, role);
        setJoining((still) => (still === next ? undefined : still));
        return sent;
      },
    });
  }

  return (
    <div className="min-h-0 flex-1 overflow-y-auto p-3 pt-0 md:p-4 md:pt-0">
      <Panel title="Team">
        <div className="staff-list">
          <Table
            columns={[
              {
                cell: (one) => (
                  <Link
                    className="flex items-center gap-3 font-medium text-ink hover:text-accent"
                    href={`/staff/people?open=${one.handle}`}
                  >
                    <Face
                      className="size-9"
                      handle={one.handle}
                      url={one.avatarUrl ?? null}
                    />
                    <span className="min-w-0 py-2 leading-snug [overflow-wrap:anywhere]">
                      {one.handle}
                      <span className="narrow mt-1">
                        <RoleTag one={one} />
                      </span>
                    </span>
                  </Link>
                ),
                key: "handle",
                label: "Person",
              },
              {
                cell: (one) => <RoleTag one={one} />,
                className: "mid",
                key: "role",
                label: "Role",
              },
              {
                cell: (one) =>
                  one.twoStep ? (
                    <span className="text-mute">On</span>
                  ) : (
                    <Tag tone="amber">Off, so staff pages stay closed</Tag>
                  ),
                className: "mid",
                key: "two-step",
                label: "Two-step",
              },
              {
                cell: (one) => (
                  <span className="text-mute">
                    {one.since ? onDate(one.since) : null}
                  </span>
                ),
                className: "wide",
                key: "since",
                label: "Since",
              },
              {
                cell: (one) =>
                  one.owner || one === joining ? null : (
                    <span className="flex justify-end gap-1">
                      {owner && one.role === "moderator" ? (
                        <Button
                          aria-label={`Make ${one.handle} an admin`}
                          onClick={() => add(one, "admin")}
                          size="compact"
                          variant="ghost"
                        >
                          Make admin
                        </Button>
                      ) : null}
                      {owner || one.role === "moderator" ? (
                        <Button
                          aria-label={`Remove ${one.handle}`}
                          onClick={() => {
                            setJoining(undefined);
                            hold({
                              about: `team ${one.handle}`,
                              said: `${one.handle} left the team.`,
                              send: () => sendRoleRemoved(one.handle, one.role),
                            });
                          }}
                          size="compact"
                          variant="ghost"
                        >
                          Remove
                        </Button>
                      ) : null}
                    </span>
                  ),
                className: "num",
                key: "remove",
                label: "",
              },
            ]}
            empty="Nobody is on the team."
            idOf={(one) => one.handle}
            label="Team"
            nameOf={(one) => one.handle}
            rows={members}
          />
        </div>
        <AddMember members={data.members} onAdd={add} owner={owner} />
      </Panel>
      <div className="mt-3 grid items-start gap-3 xl:grid-cols-2">
        {data.alerts.map((one) => (
          <Alerts channel={one} key={one.kind} />
        ))}
      </div>
    </div>
  );
}

const RoleTag = ({ one }: { one: TeamMember }) => (
  <Tag tone={one.role === "admin" ? "violet" : "grey"}>
    {one.owner ? "Owner" : ROLES[one.role].label}
  </Tag>
);

function AddMember({
  members,
  onAdd,
  owner,
}: {
  members: TeamMember[];
  onAdd: (one: TeamMember, role: StaffRole) => void;
  owner: boolean;
}) {
  const [handle, setHandle] = useState("");
  const [wrong, setWrong] = useState("");
  const [busy, setBusy] = useState<StaffRole>();

  async function add(role: StaffRole) {
    const name = handle.trim().replace(/^@/, "").toLowerCase();
    if (members.some((one) => one.handle === name))
      return setWrong(`${name} is already on the team.`);
    setBusy(role);
    try {
      const { person } = await readPerson(name);
      onAdd({ ...person, role }, role);
      setHandle("");
    } catch (error) {
      setWrong((error as Error).message);
    }
    setBusy(undefined);
  }

  return (
    <form
      className="flex flex-wrap items-start gap-2 border-t border-rule/40 p-4"
      onSubmit={(event: FormEvent) => {
        event.preventDefault();
        if (handle.trim() && !busy) void add("moderator");
      }}
    >
      <div className="w-64 max-w-full">
        <Input
          aria-describedby={wrong ? "add-trouble" : undefined}
          aria-invalid={wrong ? true : undefined}
          aria-label="Handle of someone to add"
          autoCapitalize="none"
          onChange={(event) => {
            setHandle(event.target.value);
            setWrong("");
          }}
          placeholder="Handle"
          value={handle}
        />
        {wrong ? (
          <p
            className="mt-1.5 text-meta text-stop"
            id="add-trouble"
            role="alert"
          >
            {wrong}
          </p>
        ) : null}
      </div>
      <Button
        disabled={!handle.trim() || busy === "admin"}
        loading={busy === "moderator"}
        type="submit"
        variant="primary"
      >
        Add moderator
      </Button>
      {owner ? (
        <Button
          disabled={!handle.trim() || busy === "moderator"}
          loading={busy === "admin"}
          onClick={() => void add("admin")}
        >
          Add admin
        </Button>
      ) : null}
    </form>
  );
}
