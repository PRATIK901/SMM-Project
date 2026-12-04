import type { FieldValues, Path, UseFormSetError } from "react-hook-form";

/** Copies field errors returned by a server action onto the RHF form. */
export function applyServerFieldErrors<T extends FieldValues>(
  setError: UseFormSetError<T>,
  fieldErrors: Partial<Record<string, string>> | undefined,
) {
  if (!fieldErrors) return;
  let first = true;
  for (const [name, message] of Object.entries(fieldErrors)) {
    if (!message) continue;
    setError(
      name as Path<T>,
      { type: "server", message },
      { shouldFocus: first },
    );
    first = false;
  }
}
