import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import postgres from "postgres";

/**
 * Test runs write fixtures through `createDb`, which honours
 * `SPACEBOOK_DB_SCHEMA` (set in vitest.config). This hook rebuilds the
 * dedicated `spacebook_test` schema from the drizzle migrations so tests
 * never touch — or flash data on — the shared dev database (issue #54).
 *
 * Without DATABASE_URL there is nothing to prepare; DB-backed suites
 * skip themselves.
 */
export default async function globalSetup() {
  process.loadEnvFile?.();
  const url = process.env.DATABASE_URL;
  if (!url) return;

  const admin = postgres(url, { prepare: false, max: 1 });
  await admin.unsafe("DROP SCHEMA IF EXISTS spacebook_test CASCADE");
  await admin.unsafe("CREATE SCHEMA spacebook_test");
  await admin.end();

  const test = postgres(url, {
    prepare: false,
    max: 1,
    connection: { options: "-c search_path=spacebook_test" },
  });
  const files = (await readdir("drizzle"))
    .filter((f) => f.endsWith(".sql"))
    .sort();
  for (const file of files) {
    const sql = await readFile(path.join("drizzle", file), "utf-8");
    // drizzle qualifies FK references as "public"."table" — retarget them
    // to the test schema or test fixtures would FK against live data
    const scoped = sql.replaceAll('"public"."', '"spacebook_test"."');
    for (const stmt of scoped.split("--> statement-breakpoint")) {
      if (stmt.trim()) await test.unsafe(stmt);
    }
  }
  await test.end();
}
