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
  env: NodeJS.ProcessEnv = process.env,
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
    publicUrl: env.S3_PUBLIC_URL,
  };
}

export function createStorageClient(
  config: StorageConfig = storageConfigFromEnv(),
): MinioClient {
  return new MinioClient({
    endPoint: config.endPoint,
    port: config.port,
    useSSL: config.useSSL,
    accessKey: config.accessKey,
    secretKey: config.secretKey,
  });
}

export async function ensureBucket(
  client: MinioClient,
  bucket: string,
): Promise<void> {
  if (!(await client.bucketExists(bucket))) {
    await client.makeBucket(bucket);
  }
}

export interface UploadResult {
  bucket: string;
  key: string;
  url: string;
}

export async function uploadObject(
  client: MinioClient,
  config: StorageConfig,
  key: string,
  body: Buffer | string,
  contentType = "application/octet-stream",
): Promise<UploadResult> {
  await ensureBucket(client, config.bucket);
  await client.putObject(config.bucket, key, body, undefined, {
    "Content-Type": contentType,
  });
  const base = config.publicUrl?.replace(/\/$/, "");
  const url = base
    ? `${base}/${config.bucket}/${key}`
    : `${config.useSSL ? "https" : "http"}://${config.endPoint}:${config.port}/${config.bucket}/${key}`;
  return { bucket: config.bucket, key, url };
}
