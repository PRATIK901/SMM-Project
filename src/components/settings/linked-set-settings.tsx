"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { PlusIcon } from "lucide-react";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";

import { applyServerFieldErrors } from "@/components/forms/apply-server-errors";
import { FormAlert } from "@/components/forms/form-alert";
import { TextField } from "@/components/forms/text-field";
import { Button } from "@/components/ui/button";
import { DialogFooter } from "@/components/ui/dialog";
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Checkbox } from "@/components/ui/checkbox";
import { Textarea } from "@/components/ui/textarea";
import type { ActionResult } from "@/lib/action-result";
import {
  type LinkedSetFormInput,
  linkedSetFormSchema,
} from "@/lib/settings/schemas";

import { CheckboxGroup, type CheckboxOption } from "./checkbox-group";
import { ConfirmButton } from "./confirm-button";
import { FormDialog } from "./form-dialog";
import { useAction } from "./use-action";

export interface LinkedSetRow {
  id: string;
  name: string;
  description: string | null;
  linkIds: string[];
  /** The optional on/off setting (config.flag). */
  flag?: boolean;
}

export interface LinkedSetValues {
  name: string;
  description: string;
  links: string[];
  flag: boolean;
}

/**
 * Settings list for things with a name, a description and a set of links:
 * teams (links = members) and queues (links = teams).
 */
export interface LinkedSetConfig {
  /** "team" or "queue", for labels. */
  noun: string;
  heading: string;
  intro: string;
  linksLegend: string;
  linksColumn: string;
  linksEmpty: string;
  /** Server field that holds the links ("memberIds" / "teamIds"). */
  linksField: string;
  deleteDescription: string;
  /** An optional on/off setting, e.g. a queue's round-robin assignment. */
  flag?: { label: string; description: string; column: string };
}

function LinkedSetForm({
  config,
  row,
  options,
  save,
  onDone,
}: {
  config: LinkedSetConfig;
  row: LinkedSetRow | null;
  options: CheckboxOption[];
  save: (values: LinkedSetValues) => Promise<ActionResult<unknown>>;
  onDone: () => void;
}) {
  const { pending, run } = useAction();
  const [formError, setFormError] = useState<string | null>(null);
  const form = useForm<LinkedSetFormInput>({
    resolver: zodResolver(linkedSetFormSchema),
    defaultValues: {
      name: row?.name ?? "",
      description: row?.description ?? "",
      links: row?.linkIds ?? [],
      flag: row?.flag ?? false,
    },
  });
  const { errors } = form.formState;
  const id = `${config.noun}-form`;

  const onSubmit = form.handleSubmit((values) => {
    setFormError(null);
    run(() => save(values), {
      success: row
        ? `${capitalize(config.noun)} saved.`
        : `${capitalize(config.noun)} created.`,
      onSuccess: onDone,
      onError: (r) => {
        setFormError(r.error ?? null);
        const fieldErrors = { ...r.fieldErrors };
        if (fieldErrors[config.linksField]) {
          fieldErrors.links = fieldErrors[config.linksField];
          delete fieldErrors[config.linksField];
        }
        applyServerFieldErrors(form.setError, fieldErrors);
      },
    });
  });

  return (
    <form
      onSubmit={onSubmit}
      noValidate
      aria-label={row ? `Edit ${config.noun}` : `New ${config.noun}`}
    >
      <FieldGroup>
        <FormAlert message={formError} />
        <TextField
          id={`${id}-name`}
          label="Name"
          error={errors.name?.message}
          {...form.register("name")}
        />
        <Field data-invalid={errors.description ? true : undefined}>
          <FieldLabel htmlFor={`${id}-description`}>
            Description (optional)
          </FieldLabel>
          <Textarea
            id={`${id}-description`}
            rows={3}
            aria-invalid={errors.description ? true : undefined}
            aria-describedby={`${id}-description-error`}
            {...form.register("description")}
          />
          <FieldError id={`${id}-description-error`}>
            {errors.description?.message}
          </FieldError>
        </Field>
        <Controller
          control={form.control}
          name="links"
          render={({ field, fieldState }) => (
            <CheckboxGroup
              id={`${id}-links`}
              legend={config.linksLegend}
              options={options}
              value={field.value}
              onChange={field.onChange}
              error={fieldState.error?.message}
              emptyText={config.linksEmpty}
            />
          )}
        />
        {config.flag ? (
          <Controller
            control={form.control}
            name="flag"
            render={({ field }) => (
              <Field orientation="horizontal">
                <Checkbox
                  id={`${id}-flag`}
                  checked={field.value}
                  onCheckedChange={(checked) =>
                    field.onChange(checked === true)
                  }
                  aria-describedby={`${id}-flag-description`}
                />
                <div className="flex flex-col gap-0.5">
                  <FieldLabel htmlFor={`${id}-flag`}>
                    {config.flag!.label}
                  </FieldLabel>
                  <p
                    id={`${id}-flag-description`}
                    className="text-sm text-muted-foreground"
                  >
                    {config.flag!.description}
                  </p>
                </div>
              </Field>
            )}
          />
        ) : null}
        <DialogFooter showCloseButton>
          <Button type="submit" disabled={pending}>
            {pending ? "Saving…" : row ? "Save" : `Create ${config.noun}`}
          </Button>
        </DialogFooter>
      </FieldGroup>
    </form>
  );
}

function capitalize(s: string) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export function LinkedSetSettings({
  config,
  rows,
  options,
  create,
  update,
  remove,
}: {
  config: LinkedSetConfig;
  rows: LinkedSetRow[];
  options: CheckboxOption[];
  create: (values: LinkedSetValues) => Promise<ActionResult<unknown>>;
  update: (
    id: string,
    values: LinkedSetValues,
  ) => Promise<ActionResult<unknown>>;
  remove: (id: string) => Promise<ActionResult<unknown>>;
}) {
  const [editing, setEditing] = useState<LinkedSetRow | "new" | null>(null);
  const label = new Map(options.map((o) => [o.value, o.label]));
  const headingId = `${config.noun}s-heading`;

  return (
    <section className="flex flex-col gap-4" aria-labelledby={headingId}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id={headingId} className="text-lg font-semibold">
            {config.heading}
          </h2>
          <p className="text-sm text-muted-foreground">{config.intro}</p>
        </div>
        <Button onClick={() => setEditing("new")}>
          <PlusIcon aria-hidden="true" />
          New {config.noun}
        </Button>
      </div>

      {rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">No {config.noun}s yet.</p>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead>Description</TableHead>
              <TableHead>{config.linksColumn}</TableHead>
              {config.flag ? <TableHead>{config.flag.column}</TableHead> : null}
              <TableHead>
                <span className="sr-only">Actions</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row) => (
              <TableRow key={row.id}>
                <TableCell className="font-medium">{row.name}</TableCell>
                <TableCell className="max-w-64 truncate text-muted-foreground">
                  {row.description ?? "—"}
                </TableCell>
                <TableCell className="max-w-64 truncate">
                  {row.linkIds
                    .map((id) => label.get(id))
                    .filter(Boolean)
                    .join(", ") || "—"}
                </TableCell>
                {config.flag ? (
                  <TableCell>{row.flag ? "On" : "Off"}</TableCell>
                ) : null}
                <TableCell className="text-right whitespace-nowrap">
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-label={`Edit ${row.name}`}
                    onClick={() => setEditing(row)}
                  >
                    Edit
                  </Button>
                  <ConfirmButton
                    label="Delete"
                    triggerLabel={`Delete ${row.name}`}
                    title={`Delete "${row.name}"?`}
                    description={config.deleteDescription}
                    confirmLabel={`Delete ${config.noun}`}
                    success={`${capitalize(config.noun)} deleted.`}
                    action={() => remove(row.id)}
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
        title={editing === "new" ? `New ${config.noun}` : `Edit ${config.noun}`}
      >
        {editing ? (
          <LinkedSetForm
            key={editing === "new" ? "new" : editing.id}
            config={config}
            row={editing === "new" ? null : editing}
            options={options}
            save={(values) =>
              editing === "new" ? create(values) : update(editing.id, values)
            }
            onDone={() => setEditing(null)}
          />
        ) : null}
      </FormDialog>
    </section>
  );
}
