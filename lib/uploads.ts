import { randomUUID } from "node:crypto";
import type { Client as MinioClient } from "minio";
import { uploadObject, type StorageConfig } from "@/lib/storage";

/**
 * Upload policy — all binaries go to MinIO, never Postgres/local disk.
 * `room-image`: room photos shown on cards. `ledger-csv`: migration
 * import files (production counterpart of fixtures/legacy-ledger.csv).
 */
export const UPLOAD_KINDS = {
  "room-image": {
    prefix: "rooms/",
    maxBytes: 5 * 1024 * 1024,
    types: ["image/jpeg", "image/png", "image/webp"],
    extensions: [".jpg", ".jpeg", ".png", ".webp"],
  },
  "ledger-csv": {
    prefix: "imports/",
    maxBytes: 20 * 1024 * 1024,
    types: ["text/csv", "application/vnd.ms-excel", "application/csv"],
    extensions: [".csv"],
  },
} as const;

export type UploadKind = keyof typeof UPLOAD_KINDS;

export function validateUpload(
  kind: string,
  size: number,
  contentType: string,
  filename = "",
): string | null {
  const policy = UPLOAD_KINDS[kind as UploadKind];
  if (!policy) return `unknown kind "${kind}"`;
  if (size <= 0) return "empty file";
  if (size > policy.maxBytes)
    return `file size ${size} exceeds limit ${policy.maxBytes}`;
  const type = contentType.split(";")[0].trim().toLowerCase();
  if (type === "" || type === "application/octet-stream") {
    // Clients often send octet-stream — fall back to the extension.
    const ext = filename.toLowerCase().match(/\.[a-z0-9]+$/)?.[0] ?? "";
    if ((policy.extensions as readonly string[]).includes(ext)) return null;
  }
  if (!(policy.types as readonly string[]).includes(type))
    return `type "${contentType || "unknown"}" not allowed for ${kind}`;
  return null;
}

/** Content type stored on the object — extension wins for octet-stream. */
export function storedContentType(
  kind: UploadKind,
  filename: string,
  contentType: string,
): string {
  const policy = UPLOAD_KINDS[kind];
  const type = contentType.split(";")[0].trim().toLowerCase();
  if (type && type !== "application/octet-stream") return type;
  const ext = filename.toLowerCase().match(/\.([a-z0-9]+)$/)?.[1] ?? "";
  const byExt: Record<string, string> = {
    jpg: "image/jpeg",
    jpeg: "image/jpeg",
    png: "image/png",
    webp: "image/webp",
    csv: "text/csv",
  };
  return byExt[ext] ?? policy.types[0];
}

const SAFE_EXT = /^[a-z0-9.]+$/;

/** `<prefix><uuid>-<sanitized-name>` — uuid guarantees uniqueness. */
export function buildObjectKey(kind: UploadKind, filename: string): string {
  const base = filename.split(/[\\/]/).pop() ?? "file";
  const stem = base
    .replace(/\.[^.]*$/, "")
    .replace(/[^a-zA-Z0-9_-]/g, "-")
    .replace(/-{2,}/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 60);
  const ext = (base.match(/\.([^.]*)$/)?.[1] ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
  const suffix = ext && SAFE_EXT.test(ext) ? `.${ext}` : "";
  return `${UPLOAD_KINDS[kind].prefix}${randomUUID()}-${stem || "file"}${suffix}`;
}

/** Deletes are only allowed for keys this app generates. */
export function isDeletableKey(key: string): boolean {
  if (!key || key.includes("..") || key.startsWith("/")) return false;
  return Object.values(UPLOAD_KINDS).some((k) => key.startsWith(k.prefix));
}

export interface UploadDeps {
  client: MinioClient;
  config: StorageConfig;
}

export interface UploadResponse {
  status: number;
  body: { key?: string; url?: string; bucket?: string; error?: string };
}

/** Validates a multipart upload and stores it — shared by the API route. */
export async function handleUpload(
  form: FormData,
  deps: UploadDeps,
): Promise<UploadResponse> {
  const kind = form.get("kind");
  const file = form.get("file");
  if (typeof kind !== "string" || !(file instanceof File)) {
    return { status: 400, body: { error: "kind and file are required" } };
  }
  const err = validateUpload(kind, file.size, file.type, file.name);
  if (err) return { status: 400, body: { error: err } };

  const key = buildObjectKey(kind as UploadKind, file.name);
  const body = Buffer.from(await file.arrayBuffer());
  const res = await uploadObject(
    deps.client,
    deps.config,
    key,
    body,
    storedContentType(kind as UploadKind, file.name, file.type),
  );
  return { status: 200, body: res };
}
