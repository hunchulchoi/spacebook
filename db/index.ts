import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

const globalForDb = globalThis as unknown as {
  __spacebookDb?: ReturnType<typeof drizzle<typeof schema>>;
};

export function createDb(url = process.env.DATABASE_URL) {
  if (!url) throw new Error("DATABASE_URL is not set");
  if (!globalForDb.__spacebookDb) {
    const client = postgres(url, { prepare: false });
    globalForDb.__spacebookDb = drizzle(client, { schema });
  }
  return globalForDb.__spacebookDb;
}

export type Db = ReturnType<typeof createDb>;
export { schema };
