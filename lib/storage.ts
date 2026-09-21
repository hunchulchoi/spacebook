import { Client as MinioClient } from "minio";

export interface StorageConfig {
  endPoint: string;
  port?: number;
  useSSL: boolean;
  accessKey: string;
  secretKey: string;
  bucket: string;
  publicUrl?: string;
}

/**
 * Reads MinIO/S3 config from env. Supports MINIO_ prefixed vars
 * (issue spec), with fallback to S3_/AWS_ vars already used in .env.
 */
export function storageConfigFromEnv(
  env: Record<string, string | undefined> = process.env,
): StorageConfig {
  const raw =
    env.MINIO_ENDPOINT ?? env.S3_ENDPOINT ?? env.AWS_ENDPOINT_URL_S3 ?? "";
  const accessKey =
    env.MINIO_ACCESS_KEY ?? env.S3_ACCESS_KEY_ID ?? env.AWS_ACCESS_KEY_ID ?? "";
  const secretKey =
    env.MINIO_SECRET_KEY ??
    env.S3_SECRET_ACCESS_KEY ??
    env.AWS_SECRET_ACCESS_KEY ??
    "";
  const bucket = env.MINIO_BUCKET ?? env.S3_BUCKET ?? env.AWS_S3_BUCKET ?? "";

  if (!raw || !accessKey || !secretKey || !bucket) {
    throw new Error(
      "Storage env incomplete: need MINIO_ENDPOINT (or S3_ENDPOINT), access key, secret key, bucket",
    );
  }

  const url = raw.startsWith("http") ? new URL(raw) : new URL(`http://${raw}`);

  return {
    endPoint: url.hostname,
    port: url.port ? Number(url.port) : url.protocol === "https:" ? 443 : 80,
    useSSL: url.protocol === "https:",
    accessKey,
    secretKey,
    bucket,
    publicUrl: env.MINIO_PUBLIC_URL ?? env.S3_PUBLIC_URL,
  };
}

const globalForStorage = globalThis as unknown as {
  __spacebookMinio?: MinioClient;
};

/** Memoized so route handlers reuse the HTTP connection pool. */
export function createStorageClient(
  config: StorageConfig = storageConfigFromEnv(),
): MinioClient {
  if (!globalForStorage.__spacebookMinio) {
    globalForStorage.__spacebookMinio = new MinioClient({
      endPoint: config.endPoint,
      port: config.port,
      useSSL: config.useSSL,
      accessKey: config.accessKey,
      secretKey: config.secretKey,
    });
  }
  return globalForStorage.__spacebookMinio;
}

export async function ensureBucket(
  client: MinioClient,
  bucket: string,
): Promise<void> {
  if (await client.bucketExists(bucket)) return;
  try {
    await client.makeBucket(bucket);
  } catch (e) {
    // concurrent creators race — "already exists" is fine
    if (!/already|exist/i.test(String(e))) throw e;
  }
}

export interface UploadResult {
  bucket: string;
  key: string;
  url: string;
}

/**
 * Grants anonymous read on the given prefixes (e.g. ["rooms/*"]) so
 * returned object URLs are actually fetchable by browsers. Merges into
 * any existing bucket policy instead of replacing it — import files
 * under `imports/` stay private.
 */
export async function ensurePublicRead(
  client: MinioClient,
  bucket: string,
  prefixes: string[],
): Promise<void> {
  let policy: { Version?: string; Statement?: unknown[] };
  try {
    const raw = await client.getBucketPolicy(bucket);
    policy = raw ? JSON.parse(raw) : {};
  } catch {
    policy = {}; // no policy yet
  }
  const statements = Array.isArray(policy.Statement) ? policy.Statement : [];
  const covered = new Set(
    statements.flatMap((s) => {
      const r = (s as { Resource?: string | string[] }).Resource;
      return Array.isArray(r) ? r : r ? [r] : [];
    }),
  );
  const missing = prefixes
    .map((p) => `arn:aws:s3:::${bucket}/${p}`)
    .filter((r) => !covered.has(r));
  if (missing.length === 0) return;
  statements.push({
    Sid: "PublicReadUploads",
    Effect: "Allow",
    Principal: { AWS: ["*"] },
    Action: ["s3:GetObject"],
    Resource: missing,
  });
  await client.setBucketPolicy(
    bucket,
    JSON.stringify({ Version: "2012-10-17", ...policy, Statement: statements }),
  );
}

export async function uploadObject(
  client: MinioClient,
  config: StorageConfig,
  key: string,
  body: Buffer | string,
  contentType = "application/octet-stream",
): Promise<UploadResult> {
  const cleanKey = key.replace(/^\/+/, "");
  await ensureBucket(client, config.bucket);
  const size = typeof body === "string" ? Buffer.byteLength(body) : body.length;
  await client.putObject(config.bucket, cleanKey, body, size, {
    "Content-Type": contentType,
  });
  const base = config.publicUrl?.replace(/\/+$/, "");
  const isDefaultPort =
    config.port === (config.useSSL ? 443 : 80) || !config.port;
  const port = isDefaultPort ? "" : `:${config.port}`;
  const url = base
    ? `${base}/${config.bucket}/${cleanKey}`
    : `${config.useSSL ? "https" : "http"}://${config.endPoint}${port}/${config.bucket}/${cleanKey}`;
  return { bucket: config.bucket, key: cleanKey, url: encodeURI(url) };
}

export async function deleteObject(
  client: MinioClient,
  config: StorageConfig,
  key: string,
): Promise<void> {
  await client.removeObject(config.bucket, key.replace(/^\/+/, ""));
}
