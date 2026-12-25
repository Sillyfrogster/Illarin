"use client";

import { useState } from "react";
import { useOwner } from "@/components/owner/owner-context";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Segmented } from "@/components/ui/segmented";
import { Select } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import type { PromptFragment } from "@/lib/api/query";
import {
  NameField,
  RemoveButton,
  type Section,
  SectionField,
  Sheet,
  TextField,
} from "./fields";

const ROLES = [
  { value: "system", label: "Instructions" },
  { value: "user", label: "You" },
  { value: "assistant", label: "The character" },
  { value: "user_append", label: "You, joined to the message before" },
  {
    value: "assistant_append",
    label: "The character, joined to the message before",
  },
] as const;

const PLACES = [
  { value: "", label: "Wherever the app puts it" },
  { value: "pre_history", label: "Before the chat" },
  { value: "in_history", label: "Among the messages" },
  { value: "post_history", label: "After the chat" },
] as const;

export function PromptForm({
  fresh,
  item,
  onChange,
  onRemove,
  section,
}: {
  fresh: boolean;
  item: PromptFragment;
  onChange: (part: Partial<PromptFragment>, reveals?: boolean) => void;
  onRemove: () => void;
  section: Section;
}) {
  const { work } = useOwner();
  const [asking, setAsking] = useState(false);
  const filled = Boolean(item.marker) && !item.text;
  const hideable = !item.marker && work.eligibleApps.length > 0;
  return (
    <>
      <Sheet
        aside={
          <>
            <SectionField section={section} />
            {filled ? null : (
              <>
                <Field label="Sent as">
                  <Select
                    onValueChange={(role) => onChange({ role })}
                    options={ROLES}
                    value={item.role ?? "system"}
                  />
                </Field>
                <Field label="Place in the chat">
                  <Select
                    onValueChange={(place) =>
                      onChange({ placement: place || undefined })
                    }
                    options={PLACES}
                    value={item.placement ?? ""}
                  />
                </Field>
                {item.placement === "in_history" ? (
                  <Field label="Messages from the end">
                    <Input
                      inputMode="numeric"
                      min={0}
                      onChange={(event) =>
                        onChange({
                          depth:
                            event.target.value === ""
                              ? undefined
                              : Math.max(
                                  0,
                                  Math.round(Number(event.target.value)),
                                ),
                        })
                      }
                      type="number"
                      value={item.depth ?? ""}
                    />
                  </Field>
                ) : null}
                {hideable ? (
                  <Switch
                    checked={item.private ?? false}
                    hint="Visitors see its name and a lock."
                    label="Private"
                    onCheckedChange={(on) =>
                      on ? onChange({ private: true }) : setAsking(true)
                    }
                  />
                ) : null}
              </>
            )}
            <RemoveButton onClick={onRemove}>Remove prompt</RemoveButton>
          </>
        }
      >
        <NameField
          fresh={fresh}
          onChange={(name) => onChange({ name: name || undefined })}
          value={item.name ?? ""}
        />
        <Segmented
          aria-label="When someone gets the preset"
          className="mt-5 w-full max-w-60"
          onValueChange={(next) => onChange({ enabled: next === "on" })}
          options={[
            { value: "on", label: "On" },
            { value: "off", label: "Off" },
          ]}
          value={item.enabled ? "on" : "off"}
        />
        <div className="mt-6">
          {filled ? (
            <p className="max-w-[34rem] leading-relaxed text-mute">
              The app writes this part. Move it in the list to change where it
              goes.
            </p>
          ) : (
            <TextField
              aria-label="Text"
              onText={(text) => onChange({ text })}
              placeholder="What the AI is told"
              value={item.text}
            />
          )}
        </div>
      </Sheet>
      <AlertDialog onOpenChange={setAsking} open={asking}>
        <AlertDialogContent>
          <AlertDialogTitle>Make this prompt public?</AlertDialogTitle>
          <AlertDialogDescription>
            Once you publish, visitors can read it in this version and older
            ones.
          </AlertDialogDescription>
          <AlertDialogFooter>
            <AlertDialogCancel asChild>
              <Button variant="ghost">Keep private</Button>
            </AlertDialogCancel>
            <Button
              onClick={() => {
                setAsking(false);
                onChange({ private: undefined }, true);
              }}
              variant="stop"
            >
              Make public
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
