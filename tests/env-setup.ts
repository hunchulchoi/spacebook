import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

/**
 * global-setup writes the per-run test schema name to tests/.test-schema;
 * workers read it here (setupFiles run before test modules, and before
 * their loadEnvFile calls — which never override existing env vars).
 */
const NAME_FILE = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  ".test-schema",
);
if (existsSync(NAME_FILE)) {
  const name = readFileSync(NAME_FILE, "utf-8").trim();
  if (name) process.env.SPACEBOOK_DB_SCHEMA = name;
}
