import { readFile, readdir, writeFile, unlink } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import postgres from "postgres";

/**
 * Isolated per-run schema for DB-backed tests (issue #54).
 *
 * Tests used to write fixtures into the shared dev database's `public`
 * schema, flashing fake branches on the live site between insert and
 * cleanup. Now every run creates its own `spacebook_test_<pid>`
 * schema, replays the drizzle migrations into it, hands the name to
 * workers via `.test-schema` (read by tests/env-setup.ts), and drops it
 * on teardown — concurrent runs can no longer kill each other's data.
 *
 * Without DATABASE_URL there is nothing to prepare; DB-backed suites
 * skip themselves.
 */
const HERE = path.dirname(fileURLToPath(import.meta.url));
const NAME_FILE = path.join(HERE, ".test-schema");
const DRIZZLE_DIR = path.join(HERE, "..", "drizzle");

export default async function globalSetup() {
  process.loadEnvFile?.();
  const url = process.env.DATABASE_URL;
  if (!url) return;

  const schema = `spacebook_test_${process.pid}`;
  const admin = postgres(url, { prepare: false, max: 1 });
  await admin.unsafe(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
  await admin.unsafe(`CREATE SCHEMA ${schema}`);
  const test = postgres(url, {
    prepare: false,
    max: 1,
    connection: { options: `-c search_path=${schema}` },
  });
  const files = (await readdir(DRIZZLE_DIR))
    .filter((f) => f.endsWith(".sql"))
    .sort();
  for (const file of files) {
    const sql = await readFile(path.join(DRIZZLE_DIR, file), "utf-8");
    // drizzle qualifies FK references as "public"."table" — retarget them
    // to the run's schema or fixtures would FK against live data
    const scoped = sql.replaceAll('"public"."', `"${schema}".\"`);
    // run the file whole — splitting on --> statement-breakpoint would
    // break if that marker ever appears inside a literal or comment
    await test.unsafe(scoped);
  }
  await writeFile(NAME_FILE, schema);
  return async () => {
    await admin.unsafe(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
    await admin.end();
    await test.end();
    await unlink(NAME_FILE).catch(() => {});
  };
}
