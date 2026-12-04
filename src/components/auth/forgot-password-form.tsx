"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useState, useTransition } from "react";
import { useForm } from "react-hook-form";

import { requestPasswordReset } from "@/app/(auth)/actions";
import { applyServerFieldErrors } from "@/components/forms/apply-server-errors";
import { FormAlert } from "@/components/forms/form-alert";
import { TextField } from "@/components/forms/text-field";
import { Button } from "@/components/ui/button";
import { FieldGroup } from "@/components/ui/field";
import {
  type ForgotPasswordInput,
  forgotPasswordSchema,
} from "@/lib/auth/schemas";

export function ForgotPasswordForm() {
  const [pending, startTransition] = useTransition();
  const [formError, setFormError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const form = useForm<ForgotPasswordInput>({
    resolver: zodResolver(forgotPasswordSchema),
    defaultValues: { email: "" },
  });

  const onSubmit = form.handleSubmit((values) => {
    setFormError(null);
    startTransition(async () => {
      const result = await requestPasswordReset(values);
      if (result.ok) {
        setSent(true);
      } else {
        setFormError(result.error ?? null);
        applyServerFieldErrors(form.setError, result.fieldErrors);
      }
    });
  });

  if (sent) {
    return (
      <p role="status" className="text-sm text-muted-foreground">
        If an account exists for that address, we sent a link to reset your
        password. Open it in this browser.
      </p>
    );
  }

  return (
    <form onSubmit={onSubmit} noValidate aria-label="Reset password request">
      <FieldGroup>
        <FormAlert message={formError} />
        <TextField
          id="email"
          label="Email"
          type="email"
          autoComplete="email"
          error={form.formState.errors.email?.message}
          {...form.register("email")}
        />
        <Button type="submit" className="w-full" disabled={pending}>
          {pending ? "Sending…" : "Send reset link"}
        </Button>
      </FieldGroup>
    </form>
  );
}
