import { randomUUID } from "node:crypto";
import type { Client as MinioClient } from "minio";
import {
  ensurePublicRead,
  uploadObject,
  type StorageConfig,
} from "@/lib/storage";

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
  // hasOwn guards against "__proto__"/"constructor" resolving via the
  // prototype chain to a truthy non-policy object.
  if (!Object.hasOwn(UPLOAD_KINDS, kind)) return `unknown kind "${kind}"`;
  const policy = UPLOAD_KINDS[kind as UploadKind];
  if (size <= 0) return "empty file";
  if (size > policy.maxBytes)
    return `file size ${size} exceeds limit ${policy.maxBytes}`;
  const ext = filename.toLowerCase().match(/\.[a-z0-9]+$/)?.[0] ?? "";
  // When the filename carries an extension it must be whitelisted —
  // a valid MIME must not smuggle `x.exe` through.
  if (ext && !(policy.extensions as readonly string[]).includes(ext))
    return `extension "${ext}" not allowed for ${kind}`;
  const type = contentType.split(";")[0].trim().toLowerCase();
  if (type === "" || type === "application/octet-stream") {
    // Clients often send octet-stream — fall back to the extension.
    if (ext) return null; // already whitelisted above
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

const UUID_RE = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const ISSUED_KEY_RE = new RegExp(
  `^(${Object.values(UPLOAD_KINDS)
    .map((k) => k.prefix.replace("/", "\\/"))
    .join("|")})${UUID_RE}-[a-z0-9_-]+(\\.[a-z0-9]+)?$`,
);

/** `<prefix><uuid>-<sanitized-name>.<whitelisted-ext>` — uuid guarantees uniqueness. */
export function buildObjectKey(kind: UploadKind, filename: string): string {
  const policy = UPLOAD_KINDS[kind];
  const base = filename.split(/[\\/]/).pop() ?? "file";
  const stem = base
    .replace(/\.[^.]*$/, "")
    .replace(/[^a-zA-Z0-9_-]/g, "-")
    .replace(/-{2,}/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 60);
  const rawExt = (base.match(/\.([^.]*)$/)?.[1] ?? "").toLowerCase();
  // Only extensions whitelisted for this kind survive into the key —
  // `x.html` uploaded as a room image never becomes a .html object.
  const suffix = (policy.extensions as readonly string[]).includes(`.${rawExt}`)
    ? `.${rawExt}`
    : "";
  return `${policy.prefix}${randomUUID()}-${stem || "file"}${suffix}`;
}

/** Deletes are only allowed for keys this app generates. */
export function isDeletableKey(key: string): boolean {
  return ISSUED_KEY_RE.test(key);
}

const IMAGE_MAGIC: [string, number[]][] = [
  ["image/jpeg", [0xff, 0xd8, 0xff]],
  ["image/png", [0x89, 0x50, 0x4e, 0x47]],
  // RIFF....WEBP — checked as two segments below.
];

/**
 * Verifies the payload matches what the client claims. Images must have
 * real magic bytes; CSVs must be UTF-8 text without NUL bytes.
 */
export function sniffContent(kind: UploadKind, buf: Buffer): string | null {
  if (kind === "ledger-csv") {
    if (buf.includes(0x00)) return "csv file contains NUL bytes — not text";
    try {
      new TextDecoder("utf-8", { fatal: true }).decode(buf);
    } catch {
      return "csv file is not valid UTF-8 text";
    }
    return null;
  }
  for (const [name, magic] of IMAGE_MAGIC) {
    if (magic.every((b, i) => buf[i] === b)) {
      void name;
      return null;
    }
  }
  // WEBP: "RIFF" + size + "WEBP"
  if (
    buf.length >= 12 &&
    buf.subarray(0, 4).toString("ascii") === "RIFF" &&
    buf.subarray(8, 12).toString("ascii") === "WEBP"
  )
    return null;
  return "file content is not a valid jpeg/png/webp image";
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

  const body = Buffer.from(await file.arrayBuffer());
  const sniffErr = sniffContent(kind as UploadKind, body);
  if (sniffErr) return { status: 400, body: { error: sniffErr } };

  const key = buildObjectKey(kind as UploadKind, file.name);
  // Room images are rendered in <img> tags — their prefix must be
  // publicly readable or the returned URL is a dead link.
  if (kind === "room-image") {
    await ensurePublicRead(deps.client, deps.config.bucket, ["rooms/*"]);
  }
  const res = await uploadObject(
    deps.client,
    deps.config,
    key,
    body,
    storedContentType(kind as UploadKind, file.name, file.type),
  );
  return { status: 200, body: res };
}
