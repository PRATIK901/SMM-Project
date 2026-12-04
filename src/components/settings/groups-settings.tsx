"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { useForm } from "react-hook-form";

import {
  createGroup,
  deleteGroup,
  renameGroup,
  setGroupProfiles,
} from "@/app/app/settings/actions";
import { applyServerFieldErrors } from "@/components/forms/apply-server-errors";
import { FormAlert } from "@/components/forms/form-alert";
import { TextField } from "@/components/forms/text-field";
import { Button } from "@/components/ui/button";
import { DialogFooter } from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { type GroupInput, groupSchema } from "@/lib/settings/schemas";

import { CheckboxGroup, type CheckboxOption } from "./checkbox-group";
import { ConfirmButton } from "./confirm-button";
import { FormDialog } from "./form-dialog";
import { useAction } from "./use-action";

export interface GroupRow {
  id: string;
  name: string;
  profileIds: string[];
}

function GroupNameForm({
  id,
  defaultName = "",
  submitLabel,
  onSubmitName,
  onDone,
}: {
  id: string;
  defaultName?: string;
  submitLabel: string;
  onSubmitName: (
    name: string,
  ) => ReturnType<typeof createGroup> | ReturnType<typeof renameGroup>;
  onDone: () => void;
}) {
  const { pending, run } = useAction();
  const [formError, setFormError] = useState<string | null>(null);
  const form = useForm<GroupInput>({
    resolver: zodResolver(groupSchema),
    defaultValues: { name: defaultName },
  });

  const onSubmit = form.handleSubmit((values) => {
    setFormError(null);
    run(() => onSubmitName(values.name), {
      success: "Group saved.",
      onSuccess: () => {
        form.reset({ name: "" });
        onDone();
      },
      onError: (r) => {
        setFormError(r.error ?? null);
        applyServerFieldErrors(form.setError, r.fieldErrors);
      },
    });
  });

  return (
    <form
      onSubmit={onSubmit}
      noValidate
      className="flex flex-col gap-3"
      aria-label={submitLabel}
    >
      <FormAlert message={formError} />
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
        <div className="flex-1">
          <TextField
            id={id}
            label="Group name"
            error={form.formState.errors.name?.message}
            {...form.register("name")}
          />
        </div>
        <Button type="submit" disabled={pending} className="sm:mt-6">
          {pending ? "Saving…" : submitLabel}
        </Button>
      </div>
    </form>
  );
}

function ProfilesDialog({
  group,
  profiles,
  onClose,
}: {
  group: GroupRow | null;
  profiles: CheckboxOption[];
  onClose: () => void;
}) {
  const { pending, run } = useAction();
  const [selected, setSelected] = useState<string[]>(group?.profileIds ?? []);
  const [error, setError] = useState<string | null>(null);

  return (
    <FormDialog
      open={group !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={`Profiles in ${group?.name ?? ""}`}
      description="Choose which social profiles belong to this group."
    >
      <FormAlert message={error} />
      <CheckboxGroup
        id="group-profiles"
        legend="Social profiles"
        options={profiles}
        value={selected}
        onChange={setSelected}
        emptyText="No social profiles are connected yet. Once profiles are connected, you can add them to groups here."
      />
      <DialogFooter showCloseButton>
        <Button
          disabled={pending || profiles.length === 0 || !group}
          onClick={() =>
            group &&
            run(
              () => setGroupProfiles({ id: group.id, profileIds: selected }),
              {
                success: "Group profiles saved.",
                onSuccess: onClose,
                onError: (r) => setError(r.error ?? "Something went wrong."),
              },
            )
          }
        >
          {pending ? "Saving…" : "Save profiles"}
        </Button>
      </DialogFooter>
    </FormDialog>
  );
}

export function GroupsSettings({
  groups,
  profiles,
}: {
  groups: GroupRow[];
  profiles: CheckboxOption[];
}) {
  const [renaming, setRenaming] = useState<GroupRow | null>(null);
  const [editingProfiles, setEditingProfiles] = useState<GroupRow | null>(null);

  return (
    <div className="flex flex-col gap-8">
      <section className="flex flex-col gap-3" aria-labelledby="new-group">
        <h2 id="new-group" className="text-lg font-semibold">
          New group
        </h2>
        <p className="text-sm text-muted-foreground">
          Groups organise social profiles, for example by brand or region.
        </p>
        <GroupNameForm
          id="new-group-name"
          submitLabel="Create group"
          onSubmitName={(name) => createGroup({ name })}
          onDone={() => {}}
        />
      </section>

      <section className="flex flex-col gap-3" aria-labelledby="groups-list">
        <h2 id="groups-list" className="text-lg font-semibold">
          Groups
        </h2>
        {groups.length === 0 ? (
          <p className="text-sm text-muted-foreground">No groups yet.</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Profiles</TableHead>
                <TableHead>
                  <span className="sr-only">Actions</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {groups.map((group) => (
                <TableRow key={group.id}>
                  <TableCell className="font-medium">{group.name}</TableCell>
                  <TableCell>{group.profileIds.length}</TableCell>
                  <TableCell className="text-right whitespace-nowrap">
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-label={`Choose profiles for ${group.name}`}
                      onClick={() => setEditingProfiles(group)}
                    >
                      Profiles
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-label={`Rename ${group.name}`}
                      onClick={() => setRenaming(group)}
                    >
                      Rename
                    </Button>
                    <ConfirmButton
                      label="Delete"
                      triggerLabel={`Delete ${group.name}`}
                      title={`Delete "${group.name}"?`}
                      description="Its profiles stay connected but leave this group, and tags limited to it lose it. A group that still has posts, listening topics or cases can't be deleted."
                      confirmLabel="Delete group"
                      success="Group deleted."
                      action={() => deleteGroup({ id: group.id })}
                    />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </section>

      <FormDialog
        open={renaming !== null}
        onOpenChange={(open) => {
          if (!open) setRenaming(null);
        }}
        title="Rename group"
      >
        {renaming ? (
          <GroupNameForm
            key={renaming.id}
            id="rename-group-name"
            defaultName={renaming.name}
            submitLabel="Save name"
            onSubmitName={(name) => renameGroup({ id: renaming.id, name })}
            onDone={() => setRenaming(null)}
          />
        ) : null}
      </FormDialog>

      {editingProfiles ? (
        <ProfilesDialog
          key={editingProfiles.id}
          group={editingProfiles}
          profiles={profiles}
          onClose={() => setEditingProfiles(null)}
        />
      ) : null}
    </div>
  );
}
