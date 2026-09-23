import fs from "node:fs/promises";
import path from "node:path";
import {
  createStorageClient,
  storageConfigFromEnv,
  uploadObject,
  ensurePublicRead,
} from "../lib/storage";

process.loadEnvFile?.();

export const ASSET_MAP = [
  { key: "rooms/meeting-room-a.jpg", localFile: "public/rooms/meeting-room-a.jpg", contentType: "image/jpeg" },
  { key: "rooms/seminar-room-b.jpg", localFile: "public/rooms/seminar-room-b.jpg", contentType: "image/jpeg" },
  { key: "rooms/studio-room.jpg", localFile: "public/rooms/studio-room.jpg", contentType: "image/jpeg" },
  { key: "rooms/focus-room.jpg", localFile: "public/rooms/focus-room.jpg", contentType: "image/jpeg" },
  { key: "rooms/room-a.jpg", localFile: "public/rooms/room-a.jpg", contentType: "image/jpeg" },
  { key: "rooms/room-b.jpg", localFile: "public/rooms/room-b.jpg", contentType: "image/jpeg" },
  { key: "hero/spacebook-hero.jpg", localFile: "public/spacebook-hero.jpg", contentType: "image/jpeg" },
  { key: "rooms/spacebook-demo-room.png", localFile: "public/spacebook-demo-room.png", contentType: "image/png" },
];

export async function syncAssetsToStorage() {
  const config = storageConfigFromEnv({
    ...process.env,
    S3_PUBLIC_URL: process.env.S3_PUBLIC_URL ?? process.env.MINIO_PUBLIC_URL ?? "https://s3.devfor.link",
  });
  const client = createStorageClient(config);

  const results = [];
  for (const item of ASSET_MAP) {
    const fullPath = path.join(process.cwd(), item.localFile);
    const data = await fs.readFile(fullPath);
    const res = await uploadObject(client, config, item.key, data, item.contentType);
    results.push(res);
    console.log(`[assets:sync] Uploaded ${item.key} -> ${res.url}`);
  }

  await ensurePublicRead(client, config.bucket, ["rooms/*", "hero/*"]);
  console.log(`[assets:sync] Public-read policy ensured on ${config.bucket} (rooms/*, hero/*)`);

  return results;
}

if (process.argv[1]?.endsWith("sync-assets.ts")) {
  syncAssetsToStorage()
    .then((results) => {
      console.log(`[assets:sync] Successfully synced ${results.length} assets.`);
    })
    .catch((err) => {
      console.error("[assets:sync] Failed to sync assets:", err);
      process.exit(1);
    });
}
