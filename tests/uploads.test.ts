import { describe, it, expect } from "vitest";
import {
  UPLOAD_KINDS,
  validateUpload,
  buildObjectKey,
  isDeletableKey,
  handleUpload,
  type UploadDeps,
} from "@/lib/uploads";
import {
  createStorageClient,
  deleteObject,
  storageConfigFromEnv,
  type StorageConfig,
} from "@/lib/storage";

const cfg: StorageConfig = {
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
    removeObject: async (...args: unknown[]) => {
      calls.push({ method: "removeObject", args });
    },
  };
}

function form(fileParts?: { name: string; type: string; data: string }, kind = "room-image") {
  const fd = new FormData();
  fd.set("kind", kind);
  if (fileParts) {
    fd.set(
      "file",
      new File([fileParts.data], fileParts.name, { type: fileParts.type }),
    );
  }
  return fd;
}

describe("validateUpload", () => {
  it("accepts a jpeg room image", () => {
    expect(validateUpload("room-image", 100_000, "image/jpeg")).toBeNull();
  });

  it("accepts a CSV ledger file", () => {
    expect(validateUpload("ledger-csv", 500_000, "text/csv")).toBeNull();
  });

  it("rejects unknown kinds", () => {
    expect(validateUpload("exe", 10, "image/png")).toMatch(/unknown/i);
  });

  it("rejects disallowed content types", () => {
    expect(validateUpload("room-image", 10, "text/html")).toMatch(/type/i);
    expect(validateUpload("ledger-csv", 10, "image/png")).toMatch(/type/i);
  });

  it("rejects oversize files per kind", () => {
    const over = UPLOAD_KINDS["room-image"].maxBytes + 1;
    expect(validateUpload("room-image", over, "image/png")).toMatch(/size/i);
    expect(
      validateUpload("ledger-csv", over, "text/csv"),
    ).toBeNull(); // csv cap is larger
  });

  it("rejects empty files", () => {
    expect(validateUpload("room-image", 0, "image/png")).toMatch(/empty/i);
  });

  it("falls back to the extension when type is octet-stream", () => {
    expect(
      validateUpload("ledger-csv", 100, "application/octet-stream", "a.csv"),
    ).toBeNull();
    expect(
      validateUpload("room-image", 100, "application/octet-stream", "a.png"),
    ).toBeNull();
    expect(
      validateUpload("room-image", 100, "application/octet-stream", "a.exe"),
    ).toMatch(/type/i);
  });
});

describe("buildObjectKey", () => {
  it("prefixes by kind and sanitizes the filename", () => {
    const k = buildObjectKey("room-image", "my photo 1.jpg");
    expect(k).toMatch(/^rooms\/.+\.jpg$/);
    expect(k).not.toMatch(/[가-힣\s]/);
    expect(k).not.toContain("..");
  });

  it("keeps keys unique", () => {
    expect(buildObjectKey("ledger-csv", "a.csv")).not.toBe(
      buildObjectKey("ledger-csv", "a.csv"),
    );
  });
});

describe("isDeletableKey", () => {
  it("allows keys under known prefixes only", () => {
    expect(isDeletableKey("rooms/abc.jpg")).toBe(true);
    expect(isDeletableKey("imports/abc.csv")).toBe(true);
    expect(isDeletableKey("../secret")).toBe(false);
    expect(isDeletableKey("rooms/../../x")).toBe(false);
    expect(isDeletableKey("other/x.jpg")).toBe(false);
    expect(isDeletableKey("")).toBe(false);
  });
});

describe("handleUpload", () => {
  const deps = (client = fakeClient()): UploadDeps => ({
    client: client as never,
    config: cfg,
  });

  it("uploads a valid file and returns the object URL", async () => {
    const client = fakeClient();
    const res = await handleUpload(
      form({ name: "room.jpg", type: "image/jpeg", data: "img" }),
      deps(client),
    );
    expect(res.status).toBe(200);
    expect(res.body.url).toMatch(/^http:\/\/cdn\.local\/spacebook\/rooms\//);
    expect(res.body.key).toMatch(/^rooms\//);
    expect(client.calls[0].method).toBe("putObject");
  });

  it("rejects when file or kind is missing", async () => {
    expect((await handleUpload(form(undefined), deps())).status).toBe(400);
    const noKind = new FormData();
    noKind.set("file", new File(["x"], "a.jpg", { type: "image/jpeg" }));
    expect((await handleUpload(noKind, deps())).status).toBe(400);
  });

  it("rejects disallowed type before touching storage", async () => {
    const client = fakeClient();
    const res = await handleUpload(
      form({ name: "evil.jpg", type: "text/html", data: "<h1>" }),
      deps(client),
    );
    expect(res.status).toBe(400);
    expect(client.calls.length).toBe(0);
  });
});

describe("deleteObject", () => {
  it("removes the object from the configured bucket", async () => {
    const client = fakeClient();
    await deleteObject(client as never, cfg, "rooms/abc.jpg");
    expect(client.calls[0]).toEqual({
      method: "removeObject",
      args: ["spacebook", "rooms/abc.jpg"],
    });
  });
});

// --- Real MinIO round-trip (skipped without env) ---
process.loadEnvFile?.();
let envReady = false;
try {
  storageConfigFromEnv();
  envReady = true;
} catch {
  envReady = false;
}
const runMinio = envReady ? describe : describe.skip;

runMinio("uploads against real MinIO", () => {
  it("uploads then deletes an object (AC round-trip)", async () => {
    const config = storageConfigFromEnv();
    const client = createStorageClient(config);
    const fd = new FormData();
    fd.set("kind", "ledger-csv");
    fd.set(
      "file",
      new File(["a,b\n1,2\n"], "roundtrip.csv", { type: "text/csv" }),
    );
    const res = await handleUpload(fd, { client, config });
    expect(res.status).toBe(200);
    expect(res.body.url).toContain(res.body.key as string);

    await client.statObject(config.bucket, res.body.key as string); // exists
    await deleteObject(client, config, res.body.key as string);
    await expect(
      client.statObject(config.bucket, res.body.key as string),
    ).rejects.toThrow();
  });
});
