/**
 * Form schemas shared by the client (React Hook Form) and the server actions,
 * so both validate the same way.
 */
import { z } from "zod";

import { isValidTimeZone } from "@/lib/dates";

/**
 * Supabase's password-security guide: "Anything less than 8 characters is not
 * recommended." Set the same minimum in Supabase (Auth → Providers → Email).
 * Any stricter rule set there is enforced by Supabase, and its error message
 * is shown to the user.
 */
export const PASSWORD_MIN_LENGTH = 8;

// Trim and lower-case first, then check the format (z.email() alone would
// reject surrounding spaces before .trim() runs).
const email = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email({ error: "Enter a valid email address." }));

const password = z.string().min(PASSWORD_MIN_LENGTH, {
  error: `Use at least ${PASSWORD_MIN_LENGTH} characters.`,
});

export const loginSchema = z.object({
  email,
  password: z.string().min(1, { error: "Enter your password." }),
});
export type LoginInput = z.infer<typeof loginSchema>;

export const signupSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, { error: "Enter your name." })
    .max(100, { error: "Use at most 100 characters." }),
  email,
  password,
});
export type SignupInput = z.infer<typeof signupSchema>;

export const forgotPasswordSchema = z.object({ email });
export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;

export const resetPasswordSchema = z
  .object({
    password,
    confirmPassword: z.string(),
  })
  .refine((v) => v.password === v.confirmPassword, {
    error: "Passwords do not match.",
    path: ["confirmPassword"],
  });
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;

export const createWorkspaceSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, { error: "Use at least 2 characters." })
    .max(80, { error: "Use at most 80 characters." }),
  timezone: z
    .string()
    .refine(isValidTimeZone, { error: "Choose a valid time zone." }),
});
export type CreateWorkspaceInput = z.infer<typeof createWorkspaceSchema>;

/** Field errors keyed by field name, as returned by server actions. */
export type FieldErrors<T> = Partial<Record<keyof T, string>>;

/** Result a form server action returns when it does not redirect. */
export type FormResult<T> =
  | { ok: true; message?: string }
  | { ok: false; error?: string; fieldErrors?: FieldErrors<T> };

export function fieldErrorsFrom<T>(error: z.ZodError<T>): FieldErrors<T> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? "");
    if (key && !out[key]) out[key] = issue.message;
  }
  return out as FieldErrors<T>;
}
