"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect, useState, useTransition } from "react";
import { Controller, useForm } from "react-hook-form";

import { createWorkspace } from "@/app/onboarding/actions";
import { applyServerFieldErrors } from "@/components/forms/apply-server-errors";
import { FormAlert } from "@/components/forms/form-alert";
import { TextField } from "@/components/forms/text-field";
import { Button } from "@/components/ui/button";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import {
  type CreateWorkspaceInput,
  createWorkspaceSchema,
} from "@/lib/auth/schemas";
import { DEFAULT_TIME_ZONE, getBrowserTimeZone } from "@/lib/dates";

import { TimeZoneSelect } from "./time-zone-select";

export function CreateWorkspaceForm({ trialDays }: { trialDays: number }) {
  const [pending, startTransition] = useTransition();
  const [formError, setFormError] = useState<string | null>(null);
  const form = useForm<CreateWorkspaceInput>({
    resolver: zodResolver(createWorkspaceSchema),
    defaultValues: { name: "", timezone: DEFAULT_TIME_ZONE },
  });
  const { errors } = form.formState;

  // Default to the browser's time zone (only known on the client).
  useEffect(() => {
    if (!form.getFieldState("timezone").isDirty) {
      form.setValue("timezone", getBrowserTimeZone());
    }
  }, [form]);

  const onSubmit = form.handleSubmit((values) => {
    setFormError(null);
    startTransition(async () => {
      const result = await createWorkspace(values);
      if (!result.ok) {
        setFormError(result.error ?? null);
        applyServerFieldErrors(form.setError, result.fieldErrors);
      }
    });
  });

  return (
    <form onSubmit={onSubmit} noValidate aria-label="Create workspace">
      <FieldGroup>
        <FormAlert message={formError} />
        <TextField
          id="name"
          label="Workspace name"
          autoComplete="organization"
          placeholder="Acme Marketing"
          error={errors.name?.message}
          {...form.register("name")}
        />
        <Controller
          control={form.control}
          name="timezone"
          render={({ field, fieldState }) => (
            <Field data-invalid={fieldState.error ? true : undefined}>
              <FieldLabel htmlFor="timezone">Time zone</FieldLabel>
              <TimeZoneSelect
                id="timezone"
                aria-invalid={fieldState.error ? true : undefined}
                aria-describedby="timezone-description timezone-error"
                {...field}
              />
              <FieldDescription id="timezone-description">
                Used for scheduling and reports. Defaults to your browser&apos;s
                time zone.
              </FieldDescription>
              <FieldError id="timezone-error">
                {fieldState.error?.message}
              </FieldError>
            </Field>
          )}
        />
        <Button type="submit" className="w-full" disabled={pending}>
          {pending
            ? "Creating workspace…"
            : `Create workspace and start ${trialDays}-day trial`}
        </Button>
      </FieldGroup>
    </form>
  );
}
