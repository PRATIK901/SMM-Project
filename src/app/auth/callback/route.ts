import type { EmailOtpType } from "@supabase/supabase-js";
import { type NextRequest, NextResponse } from "next/server";

import { LOGIN_PATH, safeNextPath } from "@/lib/auth/redirects";
import { createClient } from "@/lib/supabase/server";
import { type AuthIdentity, toAuthIdentity } from "@/server/auth/session";
import { getRequestOrigin } from "@/server/http";
import { recordSignIn, syncUser } from "@/server/services/account";

const EMAIL_OTP_TYPES: readonly EmailOtpType[] = [
  "signup",
  "invite",
  "magiclink",
  "recovery",
  "email_change",
  "email",
];

/**
 * Where Supabase sends users back after Google sign-in, email confirmation
 * and password-reset links. Handles both link styles from Supabase's docs:
 * - `?code=` (PKCE): Google OAuth and the default email templates.
 *   Must be opened in the browser that started the flow.
 * - `?token_hash=&type=`: custom email templates (works in any browser).
 *
 * On success it creates our User row on first login, writes the audit log,
 * and redirects to `next` (relative paths only).
 */
export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const code = searchParams.get("code");
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type") as EmailOtpType | null;
  const next = safeNextPath(searchParams.get("next"));
  const origin = await getRequestOrigin();

  const supabase = await createClient();
  let identity: AuthIdentity | null = null;

  // Both calls return the user straight from Supabase Auth, so it is trusted.
  if (code) {
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) identity = toAuthIdentity(data.user);
  } else if (tokenHash && type && EMAIL_OTP_TYPES.includes(type)) {
    const { data, error } = await supabase.auth.verifyOtp({
      type,
      token_hash: tokenHash,
    });
    if (!error) identity = toAuthIdentity(data.user);
  }

  if (!identity) {
    const reason = searchParams.get("error") ? "oauth" : "callback";
    return NextResponse.redirect(`${origin}${LOGIN_PATH}?error=${reason}`);
  }

  const { user, created } = await syncUser(identity);
  if (!created) await recordSignIn(user, identity.provider);

  return NextResponse.redirect(`${origin}${next}`);
}
