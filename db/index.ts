import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

const globalForDb = globalThis as unknown as {
  __spacebookDb?: ReturnType<typeof drizzle<typeof schema>>;
};

export function createDb(url = process.env.DATABASE_URL) {
  if (!url) throw new Error("DATABASE_URL is not set");
  if (!globalForDb.__spacebookDb) {
    // Vitest sets SPACEBOOK_DB_SCHEMA (via tests/env-setup.ts) so test
    // fixtures land in an isolated per-run schema — they used to write
    // into the shared dev database and flash fake branches on the live
    // site between insert and cleanup (#54). Test envs only.
    const testSchema =
      process.env.NODE_ENV === "test"
        ? process.env.SPACEBOOK_DB_SCHEMA
        : undefined;
    if (testSchema && !/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(testSchema)) {
      throw new Error(`Invalid SPACEBOOK_DB_SCHEMA: ${testSchema}`);
    }
    const client = postgres(url, {
      prepare: false,
      connection: testSchema
        ? { options: `-c search_path=${testSchema}` }
        : undefined,
    });
    globalForDb.__spacebookDb = drizzle(client, { schema });
  }
  return globalForDb.__spacebookDb;
}

export type Db = ReturnType<typeof createDb>;
export { schema };
