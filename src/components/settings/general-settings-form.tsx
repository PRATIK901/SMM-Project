"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";

import { saveGeneralSettings } from "@/app/app/settings/actions";
import { applyServerFieldErrors } from "@/components/forms/apply-server-errors";
import { FormAlert } from "@/components/forms/form-alert";
import { TextField } from "@/components/forms/text-field";
import { TimeZoneSelect } from "@/components/onboarding/time-zone-select";
import { Button } from "@/components/ui/button";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import {
  type WorkspaceGeneralInput,
  workspaceGeneralSchema,
} from "@/lib/settings/schemas";

import { useAction } from "./use-action";

export function GeneralSettingsForm({
  defaults,
}: {
  defaults: WorkspaceGeneralInput;
}) {
  const { pending, run } = useAction();
  const [formError, setFormError] = useState<string | null>(null);
  const form = useForm<WorkspaceGeneralInput>({
    resolver: zodResolver(workspaceGeneralSchema),
    defaultValues: defaults,
  });
  const { errors, isDirty } = form.formState;

  const onSubmit = form.handleSubmit((values) => {
    setFormError(null);
    run(() => saveGeneralSettings(values), {
      success: "Workspace settings saved.",
      onSuccess: () => form.reset(values),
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
      aria-label="General settings"
      className="max-w-lg"
    >
      <FieldGroup>
        <FormAlert message={formError} />
        <TextField
          id="workspace-name"
          label="Workspace name"
          autoComplete="organization"
          error={errors.name?.message}
          {...form.register("name")}
        />
        <Controller
          control={form.control}
          name="timezone"
          render={({ field, fieldState }) => (
            <Field data-invalid={fieldState.error ? true : undefined}>
              <FieldLabel htmlFor="workspace-timezone">Time zone</FieldLabel>
              <TimeZoneSelect
                id="workspace-timezone"
                aria-invalid={fieldState.error ? true : undefined}
                aria-describedby="workspace-timezone-description workspace-timezone-error"
                {...field}
              />
              <FieldDescription id="workspace-timezone-description">
                Used for scheduling and reports in this workspace.
              </FieldDescription>
              <FieldError id="workspace-timezone-error">
                {fieldState.error?.message}
              </FieldError>
            </Field>
          )}
        />
        <div>
          <Button type="submit" disabled={pending || !isDirty}>
            {pending ? "Saving…" : "Save changes"}
          </Button>
        </div>
      </FieldGroup>
    </form>
  );
}
