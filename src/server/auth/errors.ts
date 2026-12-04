import "server-only";

export type AccessErrorCode = "UNAUTHENTICATED" | "NO_WORKSPACE" | "FORBIDDEN";

const MESSAGES: Record<AccessErrorCode, string> = {
  UNAUTHENTICATED: "You need to log in.",
  NO_WORKSPACE: "Create or join a workspace first.",
  FORBIDDEN: "You do not have permission to do that.",
};

const STATUS: Record<AccessErrorCode, number> = {
  UNAUTHENTICATED: 401,
  NO_WORKSPACE: 403,
  FORBIDDEN: 403,
};

/** Thrown by requireUser / requireWorkspaceMember. */
export class AccessError extends Error {
  readonly code: AccessErrorCode;
  readonly status: number;

  constructor(code: AccessErrorCode) {
    super(MESSAGES[code]);
    this.name = "AccessError";
    this.code = code;
    this.status = STATUS[code];
  }
}

export function isAccessError(error: unknown): error is AccessError {
  return error instanceof AccessError;
}
