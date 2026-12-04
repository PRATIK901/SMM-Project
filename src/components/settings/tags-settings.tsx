"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { PlusIcon } from "lucide-react";
import { useState } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";

import {
  createTag,
  deleteTag,
  setTagActive,
  updateTag,
} from "@/app/app/settings/actions";
import { applyServerFieldErrors } from "@/components/forms/apply-server-errors";
import { FormAlert } from "@/components/forms/form-alert";
import { TextField } from "@/components/forms/text-field";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DialogFooter } from "@/components/ui/dialog";
import { FieldGroup } from "@/components/ui/field";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  TAG_TYPE_LABELS,
  TAG_TYPES,
  type TagInput,
  tagSchema,
  type TagType,
} from "@/lib/settings/schemas";

import { CheckboxGroup, type CheckboxOption } from "./checkbox-group";
import { ConfirmButton } from "./confirm-button";
import { FormDialog } from "./form-dialog";
import { SelectField } from "./select-field";
import { useAction } from "./use-action";

export interface TagRow {
  id: string;
  text: string;
  type: TagType;
  active: boolean;
  anyGroup: boolean;
  groupIds: string[];
}

function TagForm({
  tag,
  groups,
  onDone,
}: {
  tag: TagRow | null;
  groups: CheckboxOption[];
  onDone: () => void;
}) {
  const { pending, run } = useAction();
  const [formError, setFormError] = useState<string | null>(null);
  const form = useForm<TagInput>({
    resolver: zodResolver(tagSchema),
    defaultValues: {
      text: tag?.text ?? "",
      type: tag?.type ?? "LABEL",
      anyGroup: tag?.anyGroup ?? true,
      groupIds: tag?.groupIds ?? [],
    },
  });
  const { errors } = form.formState;
  const anyGroup = useWatch({ control: form.control, name: "anyGroup" });

  const onSubmit = form.handleSubmit((values) => {
    setFormError(null);
    run(
      () => (tag ? updateTag({ id: tag.id, ...values }) : createTag(values)),
      {
        success: tag ? "Tag saved." : "Tag created.",
        onSuccess: onDone,
        onError: (r) => {
          setFormError(r.error ?? null);
          applyServerFieldErrors(form.setError, r.fieldErrors);
        },
      },
    );
  });

  return (
    <form
      onSubmit={onSubmit}
      noValidate
      aria-label={tag ? "Edit tag" : "New tag"}
    >
      <FieldGroup>
        <FormAlert message={formError} />
        <TextField
          id="tag-text"
          label="Text"
          error={errors.text?.message}
          {...form.register("text")}
        />
        <SelectField
          id="tag-type"
          label="Type"
          options={TAG_TYPES.map((t) => ({
            value: t,
            label: TAG_TYPE_LABELS[t],
          }))}
          error={errors.type?.message}
          {...form.register("type")}
        />
        <Controller
          control={form.control}
          name="anyGroup"
          render={({ field }) => (
            <label
              htmlFor="tag-any-group"
              className="flex items-center gap-2 text-sm"
            >
              <Checkbox
                id="tag-any-group"
                checked={field.value}
                onCheckedChange={(checked) => field.onChange(checked)}
              />
              Available in any group
            </label>
          )}
        />
        <Controller
          control={form.control}
          name="groupIds"
          render={({ field, fieldState }) => (
            <CheckboxGroup
              id="tag-groups"
              legend="Available in these groups"
              options={groups}
              value={anyGroup ? [] : field.value}
              onChange={field.onChange}
              disabled={anyGroup}
              error={fieldState.error?.message}
              emptyText="No groups yet. Create groups under Settings → Groups, or make the tag available in any group."
            />
          )}
        />
        <DialogFooter showCloseButton>
          <Button type="submit" disabled={pending}>
            {pending ? "Saving…" : tag ? "Save tag" : "Create tag"}
          </Button>
        </DialogFooter>
      </FieldGroup>
    </form>
  );
}

function ArchiveButton({ tag }: { tag: TagRow }) {
  const { pending, run } = useAction();
  return (
    <Button
      variant="ghost"
      size="sm"
      disabled={pending}
      aria-label={`${tag.active ? "Archive" : "Restore"} ${tag.text}`}
      onClick={() =>
        run(() => setTagActive({ id: tag.id, active: !tag.active }), {
          success: tag.active ? "Tag archived." : "Tag restored.",
        })
      }
    >
      {tag.active ? "Archive" : "Restore"}
    </Button>
  );
}

export function TagsSettings({
  tags,
  groups,
}: {
  tags: TagRow[];
  groups: CheckboxOption[];
}) {
  const [editing, setEditing] = useState<TagRow | "new" | null>(null);
  const groupName = new Map(groups.map((g) => [g.value, g.label]));

  return (
    <section className="flex flex-col gap-4" aria-labelledby="tags-heading">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="tags-heading" className="text-lg font-semibold">
            Tags
          </h2>
          <p className="text-sm text-muted-foreground">
            Labels and campaigns for posts, messages and cases. Archived tags
            stay on existing items but can&apos;t be added to new ones.
          </p>
        </div>
        <Button onClick={() => setEditing("new")}>
          <PlusIcon aria-hidden="true" />
          New tag
        </Button>
      </div>

      {tags.length === 0 ? (
        <p className="text-sm text-muted-foreground">No tags yet.</p>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Text</TableHead>
              <TableHead>Type</TableHead>
              <TableHead>Available in</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>
                <span className="sr-only">Actions</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {tags.map((tag) => (
              <TableRow key={tag.id}>
                <TableCell className="font-medium">{tag.text}</TableCell>
                <TableCell>{TAG_TYPE_LABELS[tag.type]}</TableCell>
                <TableCell className="max-w-64 truncate">
                  {tag.anyGroup
                    ? "Any group"
                    : tag.groupIds
                        .map((id) => groupName.get(id))
                        .filter(Boolean)
                        .join(", ") || "—"}
                </TableCell>
                <TableCell>
                  <Badge variant={tag.active ? "secondary" : "outline"}>
                    {tag.active ? "Active" : "Archived"}
                  </Badge>
                </TableCell>
                <TableCell className="text-right whitespace-nowrap">
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-label={`Edit ${tag.text}`}
                    onClick={() => setEditing(tag)}
                  >
                    Edit
                  </Button>
                  <ArchiveButton tag={tag} />
                  <ConfirmButton
                    label="Delete"
                    triggerLabel={`Delete ${tag.text}`}
                    title={`Delete "${tag.text}" permanently?`}
                    description="The tag is removed from every post, message and case that has it. This can't be undone. To keep it on existing items, archive it instead."
                    confirmLabel="Delete tag"
                    success="Tag deleted."
                    action={() => deleteTag({ id: tag.id })}
                  />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}

      <FormDialog
        open={editing !== null}
        onOpenChange={(open) => {
          if (!open) setEditing(null);
        }}
        title={editing === "new" ? "New tag" : "Edit tag"}
      >
        {editing ? (
          <TagForm
            key={editing === "new" ? "new" : editing.id}
            tag={editing === "new" ? null : editing}
            groups={groups}
            onDone={() => setEditing(null)}
          />
        ) : null}
      </FormDialog>
    </section>
  );
}
