"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { type FormEvent, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  readPerson,
  readTeam,
  sendModerator,
  sendModeratorRemoved,
  type TeamMember,
} from "@/lib/api/staff";
import { Alerts } from "./Alerts";
import { useHeld } from "./held";
import { Face, onDate, Panel, Table, Tag, Waiting } from "./parts";

export function Team() {
  const { hold, isHeld } = useHeld();
  const [joining, setJoining] = useState<TeamMember>();
  const { data, error, refetch } = useQuery({
    queryFn: ({ signal }) => readTeam(signal),
    queryKey: ["staff", "team"],
  });
  if (!data) return <Waiting error={error} retry={refetch} />;
  const members = data.members.filter((one) => !isHeld(`team ${one.handle}`));
  if (joining && isHeld(`team ${joining.handle}`)) members.push(joining);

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
                    {one.handle}
                  </Link>
                ),
                key: "handle",
                label: "Person",
              },
              {
                cell: (one) => (
                  <Tag tone={one.role === "admin" ? "violet" : "grey"}>
                    {one.role === "admin" ? "Admin" : "Moderator"}
                  </Tag>
                ),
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
                  one.role === "moderator" && one.handle !== joining?.handle ? (
                    <Button
                      aria-label={`Remove ${one.handle}`}
                      onClick={() =>
                        hold({
                          about: `team ${one.handle}`,
                          said: `${one.handle} left the team.`,
                          send: () => sendModeratorRemoved(one.handle),
                        })
                      }
                      size="compact"
                      variant="ghost"
                    >
                      Remove
                    </Button>
                  ) : null,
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
        <AddModerator
          members={data.members}
          onAdd={(one) => {
            setJoining(one);
            hold({
              about: `team ${one.handle}`,
              said: `${one.handle} is a moderator.`,
              send: async () => {
                const sent = await sendModerator(one.handle);
                setJoining(undefined);
                return sent;
              },
            });
          }}
        />
      </Panel>
      <div className="mt-3 grid items-start gap-3 xl:grid-cols-2">
        {data.alerts.map((one) => (
          <Alerts channel={one} key={one.kind} />
        ))}
      </div>
    </div>
  );
}

function AddModerator({
  members,
  onAdd,
}: {
  members: TeamMember[];
  onAdd: (one: TeamMember) => void;
}) {
  const [handle, setHandle] = useState("");
  const [wrong, setWrong] = useState("");
  const [busy, setBusy] = useState(false);

  async function add(event: FormEvent) {
    event.preventDefault();
    const name = handle.trim().replace(/^@/, "").toLowerCase();
    if (members.some((one) => one.handle === name))
      return setWrong(`${name} is already on the team.`);
    setBusy(true);
    try {
      const { person } = await readPerson(name);
      onAdd({ ...person, role: "moderator" });
      setHandle("");
    } catch (error) {
      setWrong((error as Error).message);
    }
    setBusy(false);
  }

  return (
    <form
      className="flex flex-wrap items-start gap-2 border-t border-rule/40 p-4"
      onSubmit={add}
    >
      <div className="w-64 max-w-full">
        <Input
          aria-describedby={wrong ? "add-trouble" : undefined}
          aria-invalid={wrong ? true : undefined}
          aria-label="Handle of a new moderator"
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
        disabled={!handle.trim()}
        loading={busy}
        type="submit"
        variant="primary"
      >
        Add moderator
      </Button>
    </form>
  );
}
