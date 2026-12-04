"use server";

import { redirect } from "next/navigation";

import { authErrorMessage } from "@/lib/auth/errors";
import {
  LOGIN_PATH,
  ONBOARDING_PATH,
  safeNextPath,
} from "@/lib/auth/redirects";
import {
  fieldErrorsFrom,
  forgotPasswordSchema,
  type FormResult,
  type LoginInput,
  loginSchema,
  type ResetPasswordInput,
  resetPasswordSchema,
  type SignupInput,
  signupSchema,
} from "@/lib/auth/schemas";
import { createClient } from "@/lib/supabase/server";
import { getAuthIdentity, toAuthIdentity } from "@/server/auth/session";
import { clearWorkspaceCookie } from "@/server/auth/workspace-cookie";
import { getRequestOrigin } from "@/server/http";
import { recordSignIn, syncUser } from "@/server/services/account";

/** "<origin>/auth/callback?next=<path>": where Supabase sends users back. */
async function callbackUrl(next: string): Promise<string> {
  const origin = await getRequestOrigin();
  return `${origin}/auth/callback?next=${encodeURIComponent(next)}`;
}

export async function signIn(
  input: LoginInput,
  next?: string | null,
): Promise<FormResult<LoginInput>> {
  const parsed = loginSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, fieldErrors: fieldErrorsFrom(parsed.error) };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithPassword(parsed.data);
  const identity = toAuthIdentity(data?.user);
  if (error || !identity) {
    return { ok: false, error: authErrorMessage(error) };
  }

  const { user } = await syncUser(identity);
  await recordSignIn(user, identity.provider ?? "email");
  redirect(safeNextPath(next));
}

/** "check-email" when Supabase needs the address confirmed first. */
export type SignUpResult =
  FormResult<SignupInput> | { ok: true; checkEmail: true };

export async function signUp(input: SignupInput): Promise<SignUpResult> {
  const parsed = signupSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, fieldErrors: fieldErrorsFrom(parsed.error) };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email: parsed.data.email,
    password: parsed.data.password,
    options: {
      emailRedirectTo: await callbackUrl(ONBOARDING_PATH),
      data: { full_name: parsed.data.name },
    },
  });
  if (error) {
    const message = authErrorMessage(error);
    return error.code === "user_already_exists" || error.code === "email_exists"
      ? { ok: false, fieldErrors: { email: message } }
      : { ok: false, error: message };
  }

  // Supabase returns a session only when "Confirm email" is OFF. With it ON
  // (or for an existing address, which Supabase hides), session is null and
  // the user must follow the link in their email.
  const identity = toAuthIdentity(data.user);
  if (!data.session || !identity) {
    return { ok: true, checkEmail: true };
  }

  await syncUser(identity);
  redirect(ONBOARDING_PATH);
}

export async function signInWithGoogle(next?: string | null) {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: await callbackUrl(safeNextPath(next)) },
  });
  if (error || !data.url) {
    redirect(`${LOGIN_PATH}?error=oauth`);
  }
  redirect(data.url);
}

export async function requestPasswordReset(input: {
  email: string;
}): Promise<FormResult<{ email: string }>> {
  const parsed = forgotPasswordSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, fieldErrors: fieldErrorsFrom(parsed.error) };
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.resetPasswordForEmail(
    parsed.data.email,
    { redirectTo: await callbackUrl("/reset-password") },
  );
  // Rate limits are worth reporting; anything else gets the same answer so
  // the form never reveals whether an account exists.
  if (error?.code?.startsWith("over_")) {
    return { ok: false, error: authErrorMessage(error) };
  }
  return { ok: true };
}

export async function updatePassword(
  input: ResetPasswordInput,
): Promise<FormResult<ResetPasswordInput>> {
  const parsed = resetPasswordSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, fieldErrors: fieldErrorsFrom(parsed.error) };
  }

  // The reset link signs the user in (recovery session) before this runs.
  if (!(await getAuthIdentity())) {
    return {
      ok: false,
      error: "Your reset link has expired. Request a new one.",
    };
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.updateUser({
    password: parsed.data.password,
  });
  if (error) {
    return { ok: false, fieldErrors: { password: authErrorMessage(error) } };
  }
  redirect("/app");
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  await clearWorkspaceCookie();
  redirect(LOGIN_PATH);
}
