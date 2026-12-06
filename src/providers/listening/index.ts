/**
 * The listening source this deployment uses. Only the Demo source exists:
 * the reference doc names no source of public social data, and a real one
 * is added only once its official API docs are provided (CLAUDE.md rule 2).
 */
import { demoListeningSource } from "./demo";
import type { ListeningSource } from "./types";

export type * from "./types";

export function getListeningSource(): ListeningSource {
  return demoListeningSource;
}
