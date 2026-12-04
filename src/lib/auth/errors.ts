/**
 * User-facing messages for Supabase Auth error codes. Codes are from
 * Supabase's "Error codes" guide (docs/guides/auth/debugging/error-codes).
 */
const MESSAGES: Record<string, string> = {
  invalid_credentials: "Incorrect email or password.",
  email_not_confirmed:
    "Confirm your email address first. Check your inbox for the link.",
  user_already_exists:
    "An account with this email already exists. Log in instead.",
  email_exists: "An account with this email already exists. Log in instead.",
  weak_password: "Choose a stronger password.",
  same_password: "Choose a password different from your current one.",
  email_address_invalid: "This email address can't be used. Try another one.",
  over_email_send_rate_limit:
    "Too many emails sent to this address. Wait a while and try again.",
  over_request_rate_limit: "Too many attempts. Try again in a few minutes.",
  signup_disabled: "New sign-ups are currently disabled.",
  email_provider_disabled: "Email and password sign-up is disabled.",
  provider_disabled: "This sign-in method is not enabled.",
  otp_expired: "This link has expired. Request a new one.",
  flow_state_expired: "This sign-in attempt expired. Please try again.",
  flow_state_not_found: "This sign-in attempt expired. Please try again.",
  bad_code_verifier:
    "Open the link in the same browser you started from, or try again.",
};

export const GENERIC_AUTH_ERROR = "Something went wrong. Please try again.";

export function authErrorMessage(
  error: { code?: string | null; message?: string | null } | null | undefined,
): string {
  if (!error) return GENERIC_AUTH_ERROR;
  if (error.code && MESSAGES[error.code]) return MESSAGES[error.code];
  // Supabase's weak-password message lists the unmet rules; it is safe to show.
  if (error.message && /password/i.test(error.message)) return error.message;
  return GENERIC_AUTH_ERROR;
}

/** Messages for ?error= codes the callback route sends to /login. */
export const LOGIN_ERROR_MESSAGES: Record<string, string> = {
  callback: "That sign-in link is invalid or has expired. Please try again.",
  oauth: "Google sign-in was cancelled or failed. Please try again.",
};
