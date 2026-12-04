"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import Link from "next/link";
import { useState, useTransition } from "react";
import { useForm } from "react-hook-form";

import { signIn } from "@/app/(auth)/actions";
import { applyServerFieldErrors } from "@/components/forms/apply-server-errors";
import { FormAlert } from "@/components/forms/form-alert";
import { TextField } from "@/components/forms/text-field";
import { Button } from "@/components/ui/button";
import { FieldGroup } from "@/components/ui/field";
import { type LoginInput, loginSchema } from "@/lib/auth/schemas";

export function LoginForm({
  next,
  initialError,
}: {
  next?: string | null;
  initialError?: string | null;
}) {
  const [pending, startTransition] = useTransition();
  const [formError, setFormError] = useState<string | null>(
    initialError ?? null,
  );
  const form = useForm<LoginInput>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: "", password: "" },
  });
  const { errors } = form.formState;

  const onSubmit = form.handleSubmit((values) => {
    setFormError(null);
    startTransition(async () => {
      const result = await signIn(values, next);
      if (!result.ok) {
        setFormError(result.error ?? null);
        applyServerFieldErrors(form.setError, result.fieldErrors);
      }
    });
  });

  return (
    <form onSubmit={onSubmit} noValidate aria-label="Log in">
      <FieldGroup>
        <FormAlert message={formError} />
        <TextField
          id="email"
          label="Email"
          type="email"
          autoComplete="email"
          error={errors.email?.message}
          {...form.register("email")}
        />
        <TextField
          id="password"
          label="Password"
          type="password"
          autoComplete="current-password"
          error={errors.password?.message}
          description={
            <Link
              href="/forgot-password"
              className="underline underline-offset-4"
            >
              Forgot your password?
            </Link>
          }
          {...form.register("password")}
        />
        <Button type="submit" className="w-full" disabled={pending}>
          {pending ? "Logging in…" : "Log in"}
        </Button>
      </FieldGroup>
    </form>
  );
}
