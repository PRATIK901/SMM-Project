import "server-only";

/**
 * A refusal the user should see (e.g. "a workspace needs an owner").
 * workspaceAction() turns it into a form error; `field` targets one input.
 */
export class UserError extends Error {
  readonly field?: string;

  constructor(message: string, field?: string) {
    super(message);
    this.name = "UserError";
    this.field = field;
  }
}
