"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { MailCheckIcon } from "lucide-react";
import Link from "next/link";
import { useState, useTransition } from "react";
import { useForm } from "react-hook-form";

import { signUp } from "@/app/(auth)/actions";
import { applyServerFieldErrors } from "@/components/forms/apply-server-errors";
import { FormAlert } from "@/components/forms/form-alert";
import { TextField } from "@/components/forms/text-field";
import { Button } from "@/components/ui/button";
import { FieldGroup } from "@/components/ui/field";
import {
  PASSWORD_MIN_LENGTH,
  type SignupInput,
  signupSchema,
} from "@/lib/auth/schemas";

export function SignupForm({ next }: { next?: string | null }) {
  const [pending, startTransition] = useTransition();
  const [formError, setFormError] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const form = useForm<SignupInput>({
    resolver: zodResolver(signupSchema),
    defaultValues: { name: "", email: "", password: "" },
  });
  const { errors } = form.formState;

  const onSubmit = form.handleSubmit((values) => {
    setFormError(null);
    startTransition(async () => {
      const result = await signUp(values, next);
      if (!result.ok) {
        setFormError(result.error ?? null);
        applyServerFieldErrors(form.setError, result.fieldErrors);
      } else if ("checkEmail" in result) {
        setSentTo(values.email);
      }
      // Otherwise the action redirected to onboarding.
    });
  });

  if (sentTo) {
    return (
      <div
        className="flex flex-col items-center gap-3 text-center"
        role="status"
      >
        <MailCheckIcon
          aria-hidden="true"
          className="size-8 text-muted-foreground"
        />
        <h2 className="text-lg font-semibold">Check your email</h2>
        <p className="text-sm text-muted-foreground">
          We sent a confirmation link to <strong>{sentTo}</strong>. Open it in
          this browser to finish creating your account.
        </p>
        <Link
          href={next ? `/login?next=${encodeURIComponent(next)}` : "/login"}
          className="text-sm underline underline-offset-4"
        >
          Back to log in
        </Link>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} noValidate aria-label="Sign up">
      <FieldGroup>
        <FormAlert message={formError} />
        <TextField
          id="name"
          label="Full name"
          autoComplete="name"
          error={errors.name?.message}
          {...form.register("name")}
        />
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
          autoComplete="new-password"
          description={`At least ${PASSWORD_MIN_LENGTH} characters.`}
          error={errors.password?.message}
          {...form.register("password")}
        />
        <Button type="submit" className="w-full" disabled={pending}>
          {pending ? "Creating account…" : "Create account"}
        </Button>
      </FieldGroup>
    </form>
  );
}
