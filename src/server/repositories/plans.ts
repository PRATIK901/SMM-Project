import "server-only";

import { type Db, resolveDb } from "./db";

/** Plans are global reference data (seeded from src/config/plans.ts). */
export async function findPlanByCode(code: string, db?: Db) {
  return resolveDb(db).plan.findUnique({
    where: { code },
    select: { id: true, code: true, name: true },
  });
}
