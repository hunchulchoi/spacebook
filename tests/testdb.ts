import postgres from "postgres";

/**
 * Raw postgres client honouring the isolated test schema
 * (`SPACEBOOK_DB_SCHEMA` — set by vitest.config). Files that build their
 * own client instead of `createDb()` must go through this helper or
 * fixtures land in `public` and flash on the live site (issue #54).
 */
export function testPg(url: string): ReturnType<typeof postgres> {
  const schema =
    process.env.NODE_ENV === "test"
      ? process.env.SPACEBOOK_DB_SCHEMA
      : undefined;
  if (schema && !/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(schema)) {
    throw new Error(`Invalid SPACEBOOK_DB_SCHEMA: ${schema}`);
  }
  return postgres(url, {
    prepare: false,
    connection: schema
      ? { options: `-c search_path=${schema}` }
      : undefined,
  });
}
