/**
 * Issue #54 — test fixtures must live in the isolated `spacebook_test`
 * schema, never the shared dev/prod data. The suite used to insert fake
 * branches into the public schema where they flashed on the live site
 * between insert and cleanup.
 */
process.loadEnvFile?.();
const run = process.env.DATABASE_URL ? describe : describe.skip;

import { describe, it, expect } from "vitest";
import postgres from "postgres";

run("test schema isolation", () => {
  it("createDb connects with search_path=spacebook_test", async () => {
    const { createDb } = await import("@/db");
    const { sql } = await import("drizzle-orm");
    const rows = (await createDb().execute(
      sql`SELECT current_schema() AS s`,
    )) as unknown as { s: string }[];
    expect(rows[0].s).toBe("spacebook_test");
  });

  it("fixture rows never land in the public schema", async () => {
    const { createDb, schema } = await import("@/db");
    const db = createDb();
    const [branch] = await db
      .insert(schema.branches)
      .values({ name: "격리검증지점" })
      .returning({ id: schema.branches.id });

    const pub = postgres(process.env.DATABASE_URL!, {
      prepare: false,
      max: 1,
    });
    try {
      const leaked = await pub`
        SELECT count(*)::int AS c FROM public.branches
        WHERE name = '격리검증지점'`;
      expect(leaked[0].c).toBe(0);
      const inTest = await pub`
        SELECT count(*)::int AS c FROM spacebook_test.branches
        WHERE name = '격리검증지점'`;
      expect(inTest[0].c).toBe(1);
    } finally {
      await pub.end();
      await db
        .delete(schema.branches)
        .where(
          (await import("drizzle-orm")).eq(schema.branches.id, branch.id),
        );
    }
  });
});
