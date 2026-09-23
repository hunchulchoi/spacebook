/** Safely relabels only the known demonstration rooms; preserves IDs and pricing. */
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { and, eq } from "drizzle-orm";
import * as schema from "../db/schema";
import { planPracticeRoomUpdates, publicPracticePhotoBase } from "../lib/practice-rooms";

process.loadEnvFile?.();

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is not set");

const photoBase = publicPracticePhotoBase({
  S3_PUBLIC_URL: process.env.S3_PUBLIC_URL,
  MINIO_PUBLIC_URL: process.env.MINIO_PUBLIC_URL,
  MINIO_BUCKET: process.env.MINIO_BUCKET,
  S3_BUCKET: process.env.S3_BUCKET,
});
const client = postgres(url, { prepare: false });
const db = drizzle(client, { schema });

async function main() {
  const rows = await db
    .select({
      id: schema.rooms.id,
      branchName: schema.branches.name,
      name: schema.rooms.name,
      photoUrl: schema.rooms.photoUrl,
    })
    .from(schema.rooms)
    .innerJoin(schema.branches, eq(schema.rooms.branchId, schema.branches.id));
  const updates = planPracticeRoomUpdates(rows, photoBase);
  if (updates.length !== 8) {
    throw new Error(`expected 8 known demo rooms, found ${updates.length}; no updates applied`);
  }
  if (!process.argv.includes("--apply")) {
    for (const row of updates) {
      console.log(`${row.currentName} -> ${row.name}: ${row.photoUrl}`);
    }
    console.log("dry run; pass --apply after images are available");
    return;
  }

  await db.transaction(async (tx) => {
    for (const row of updates) {
      const changed = await tx
        .update(schema.rooms)
        .set({ name: row.name, photoUrl: row.photoUrl, photoUrls: row.photoUrls, amenities: row.amenities })
        .where(and(eq(schema.rooms.id, row.id), eq(schema.rooms.name, row.currentName)))
        .returning({ id: schema.rooms.id });
      if (changed.length !== 1) {
        throw new Error(`room changed during sync: ${row.id}`);
      }
    }
  });
  console.log(`updated ${updates.length} practice demo rooms`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => client.end());
