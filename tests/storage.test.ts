import { describe, it, expect } from "vitest";
import {
  storageConfigFromEnv,
  uploadObject,
  type StorageConfig,
} from "@/lib/storage";

const base = {
  MINIO_ENDPOINT: "http://minio.local:9000",
  MINIO_ACCESS_KEY: "ak",
  MINIO_SECRET_KEY: "sk",
  MINIO_BUCKET: "spacebook",
  S3_PUBLIC_URL: "http://cdn.local",
};

describe("storageConfigFromEnv", () => {
  it("parses MINIO_* env vars", () => {
    const c = storageConfigFromEnv(base as NodeJS.ProcessEnv);
    expect(c.endPoint).toBe("minio.local");
    expect(c.port).toBe(9000);
    expect(c.useSSL).toBe(false);
    expect(c.accessKey).toBe("ak");
    expect(c.secretKey).toBe("sk");
    expect(c.bucket).toBe("spacebook");
  });

  it("falls back to S3_*/AWS_* env vars", () => {
    const c = storageConfigFromEnv({
      S3_ENDPOINT: "https://s3.local:9443",
      AWS_ACCESS_KEY_ID: "ak2",
      AWS_SECRET_ACCESS_KEY: "sk2",
      AWS_S3_BUCKET: "b2",
    } as NodeJS.ProcessEnv);
    expect(c.endPoint).toBe("s3.local");
    expect(c.port).toBe(9443);
    expect(c.useSSL).toBe(true);
    expect(c.bucket).toBe("b2");
  });

  it("throws when env is incomplete", () => {
    expect(() => storageConfigFromEnv({} as NodeJS.ProcessEnv)).toThrow(
      /env incomplete/i,
    );
  });
});

describe("uploadObject", () => {
  const config: StorageConfig = {
    endPoint: "minio.local",
    port: 9000,
    useSSL: false,
    accessKey: "ak",
    secretKey: "sk",
    bucket: "spacebook",
    publicUrl: "http://cdn.local",
  };

  function fakeClient() {
    const calls: { method: string; args: unknown[] }[] = [];
    return {
      calls,
      bucketExists: async () => true,
      makeBucket: async () => {},
      putObject: async (...args: unknown[]) => {
        calls.push({ method: "putObject", args });
      },
    };
  }

  it("uploads and returns public URL", async () => {
    const client = fakeClient();
    const res = await uploadObject(
      client as never,
      config,
      "rooms/r1.jpg",
      Buffer.from("img"),
      "image/jpeg",
    );
    expect(res.url).toBe("http://cdn.local/spacebook/rooms/r1.jpg");
    expect(client.calls[0].args[0]).toBe("spacebook");
    expect(client.calls[0].args[1]).toBe("rooms/r1.jpg");
  });

  it("creates bucket when missing", async () => {
    let made = false;
    const client = {
      bucketExists: async () => false,
      makeBucket: async () => {
        made = true;
      },
      putObject: async () => {},
    };
    await uploadObject(client as never, config, "k", "v");
    expect(made).toBe(true);
  });
});
