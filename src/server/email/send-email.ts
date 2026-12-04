import "server-only";

export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
}

export type SendEmailResult =
  { sent: true } | { sent: false; reason: "not_configured" };

/**
 * Sends a transactional email.
 *
 * TODO(email): no email provider is configured yet, so this sends nothing
 * and returns { sent: false }. To add one: install its official SDK, add its
 * API key to src/server/env.ts and .env.example, and send `message` here.
 * Callers already handle both results (the UI shows the link to copy when
 * the email was not sent).
 */
export async function sendEmail(
  message: EmailMessage,
): Promise<SendEmailResult> {
  void message;
  return { sent: false, reason: "not_configured" };
}
