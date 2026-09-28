/**
 * Issue #54 — test fixtures must live in the isolated per-run schema,
 * never the shared dev/prod data. The suite used to insert fake
 * branches into the public schema where they flashed on the live site
 * between insert and cleanup.
 */
import { describe, it, expect } from "vitest";
import postgres from "postgres";

process.loadEnvFile?.();
const run = process.env.DATABASE_URL ? describe : describe.skip;

run("test schema isolation", () => {
  it("createDb connects with the run's isolated schema", async () => {
    const { createDb } = await import("@/db");
    const { sql } = await import("drizzle-orm");
    const rows = (await createDb().execute(
      sql`SELECT current_schema() AS s`,
    )) as unknown as { s: string }[];
    expect(rows[0].s).toBe(process.env.SPACEBOOK_DB_SCHEMA);
    expect(rows[0].s).toMatch(/^spacebook_test_/);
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
      // a fresh CI database may not have a public.branches at all —
      // absence is a pass, not a failure
      const exists = await pub`SELECT to_regclass('public.branches') AS t`;
      if (exists[0].t) {
        const leaked = await pub`
          SELECT count(*)::int AS c FROM public.branches
          WHERE name = '격리검증지점'`;
        expect(leaked[0].c).toBe(0);
      }
      const sch = process.env.SPACEBOOK_DB_SCHEMA ?? "";
      expect(sch).toMatch(/^spacebook_test_\d+$/);
      const inTest = await pub.unsafe(
        `SELECT count(*)::int AS c FROM ${sch}.branches WHERE name = '격리검증지점'`,
      );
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
