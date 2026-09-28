import postgres from "postgres";

/**
 * Raw postgres client honouring the isolated test schema
 * (`SPACEBOOK_DB_SCHEMA` — set by vitest.config). Files that build their
 * own client instead of `createDb()` must go through this helper or
 * fixtures land in `public` and flash on the live site (issue #54).
 */
export function testPg(url: string): ReturnType<typeof postgres> {
  const schema = process.env.SPACEBOOK_DB_SCHEMA;
  return postgres(url, {
    prepare: false,
    connection: schema
      ? { options: `-c search_path=${schema}` }
      : undefined,
  });
}
