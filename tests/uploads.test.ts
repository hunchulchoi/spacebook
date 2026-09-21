import { describe, it, expect } from "vitest";
import {
  UPLOAD_KINDS,
  validateUpload,
  sniffContent,
  buildObjectKey,
  isDeletableKey,
  handleUpload,
  type UploadDeps,
} from "@/lib/uploads";
import {
  createStorageClient,
  deleteObject,
  ensurePublicRead,
  storageConfigFromEnv,
  type StorageConfig,
} from "@/lib/storage";

// Minimal valid JPEG magic bytes for content sniffing.
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46]);
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

const cfg: StorageConfig = {
  endPoint: "minio.local",
  port: 9000,
  useSSL: false,
  accessKey: "ak",
  secretKey: "sk",
  bucket: "spacebook",
  publicUrl: "http://cdn.local",
};

function fakeClient(policyJson = "") {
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
    getBucketPolicy: async () => {
      if (!policyJson) throw new Error("NoSuchBucketPolicy");
      return policyJson;
    },
    setBucketPolicy: async (...args: unknown[]) => {
      calls.push({ method: "setBucketPolicy", args });
    },
  };
}

function form(fileParts?: { name: string; type: string; data: string | Uint8Array<ArrayBuffer> }, kind = "room-image") {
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

  it("rejects prototype-chain kinds like __proto__", () => {
    expect(validateUpload("__proto__", 10, "image/png")).toMatch(/unknown/i);
    expect(validateUpload("constructor", 10, "image/png")).toMatch(/unknown/i);
  });

  it("rejects whitelisted MIME with a disallowed filename extension", () => {
    expect(
      validateUpload("room-image", 100, "image/jpeg", "malware.exe"),
    ).toMatch(/extension/i);
    expect(validateUpload("room-image", 100, "image/jpeg", "photo")).toBeNull();
    expect(
      validateUpload("room-image", 100, "image/jpeg", "photo.jpg"),
    ).toBeNull();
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
    expect(
      validateUpload(
        "ledger-csv",
        UPLOAD_KINDS["ledger-csv"].maxBytes + 1,
        "text/csv",
      ),
    ).toMatch(/size/i);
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
    ).toMatch(/extension|type/i);
  });
});

describe("buildObjectKey", () => {
  it("prefixes by kind and sanitizes the filename", () => {
    const k = buildObjectKey("room-image", "my photo 1.jpg");
    expect(k).toMatch(/^rooms\/.+\.jpg$/);
    expect(k).not.toMatch(/[가-힣\s]/);
    expect(k).not.toContain("..");
  });

  it("drops extensions not whitelisted for the kind", () => {
    expect(buildObjectKey("room-image", "exploit.html")).not.toMatch(
      /\.html$/,
    );
    expect(buildObjectKey("room-image", "exploit.html")).not.toMatch(
      /\.[a-z]+$/,
    );
    expect(buildObjectKey("ledger-csv", "a.png")).not.toMatch(/\.png$/);
  });

  it("keeps keys unique", () => {
    expect(buildObjectKey("ledger-csv", "a.csv")).not.toBe(
      buildObjectKey("ledger-csv", "a.csv"),
    );
  });
});

describe("isDeletableKey", () => {
  const issued =
    "rooms/550e8400-e29b-41d4-a716-446655440000-photo.jpg";
  const issuedCsv =
    "imports/550e8400-e29b-41d4-a716-446655440000-ledger.csv";

  it("allows only keys this app issued (prefix + uuid + name)", () => {
    expect(isDeletableKey(issued)).toBe(true);
    expect(isDeletableKey(issuedCsv)).toBe(true);
    expect(isDeletableKey("../secret")).toBe(false);
    expect(isDeletableKey("rooms/../../x")).toBe(false);
    expect(isDeletableKey("other/x.jpg")).toBe(false);
    expect(isDeletableKey("")).toBe(false);
  });

  it("rejects prefix roots and non-uuid keys under known prefixes", () => {
    expect(isDeletableKey("rooms/")).toBe(false);
    expect(isDeletableKey("imports/")).toBe(false);
    expect(isDeletableKey("rooms/abc.jpg")).toBe(false);
    expect(isDeletableKey("rooms/not-a-uuid-x.jpg")).toBe(false);
  });

  it("accepts keys produced by buildObjectKey", () => {
    expect(isDeletableKey(buildObjectKey("room-image", "p.png"))).toBe(true);
    expect(isDeletableKey(buildObjectKey("ledger-csv", "l.csv"))).toBe(true);
  });
});

describe("sniffContent", () => {
  it("accepts real jpeg/png magic bytes", () => {
    expect(sniffContent("room-image", Buffer.from(JPEG))).toBeNull();
    expect(sniffContent("room-image", Buffer.from(PNG))).toBeNull();
    expect(
      sniffContent("room-image", Buffer.from("RIFF\x00\x00\x00\x00WEBPxx")),
    ).toBeNull();
  });

  it("rejects text masquerading as an image", () => {
    expect(sniffContent("room-image", Buffer.from("<html>"))).toMatch(
      /not a valid/i,
    );
  });

  it("rejects binary/non-UTF-8 csv payloads", () => {
    expect(sniffContent("ledger-csv", Buffer.from("a,b\n1,2\n"))).toBeNull();
    expect(
      sniffContent("ledger-csv", Buffer.from([0x00, 0x01, 0x02])),
    ).toMatch(/NUL/);
    expect(
      sniffContent("ledger-csv", Buffer.from([0xff, 0xfe, 0x61])),
    ).toMatch(/UTF-8/);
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
      form({ name: "room.jpg", type: "image/jpeg", data: JPEG }),
      deps(client),
    );
    expect(res.status).toBe(200);
    expect(res.body.url).toMatch(/^http:\/\/cdn\.local\/spacebook\/rooms\//);
    expect(res.body.key).toMatch(/^rooms\//);
    expect(client.calls.map((c) => c.method)).toContain("putObject");
    // room images need the public-read policy before the object is served
    expect(client.calls.map((c) => c.method)).toContain("setBucketPolicy");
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

  it("rejects payloads whose bytes don't match the declared type", async () => {
    const client = fakeClient();
    const res = await handleUpload(
      form({ name: "fake.jpg", type: "image/jpeg", data: "not an image" }),
      deps(client),
    );
    expect(res.status).toBe(400);
    expect(res.body.error).toMatch(/not a valid/i);
    expect(client.calls.length).toBe(0);
  });
});

describe("ensurePublicRead", () => {
  it("adds a public-read statement for missing prefixes", async () => {
    const client = fakeClient();
    await ensurePublicRead(client as never, "spacebook", ["rooms/*"]);
    const call = client.calls.find((c) => c.method === "setBucketPolicy")!;
    const policy = JSON.parse(call.args[1] as string);
    const stmt = policy.Statement.find(
      (s: { Sid?: string }) => s.Sid === "PublicReadUploads",
    );
    expect(stmt.Resource).toContain("arn:aws:s3:::spacebook/rooms/*");
  });

  it("is a no-op when the prefix is already covered", async () => {
    const existing = JSON.stringify({
      Version: "2012-10-17",
      Statement: [
        {
          Sid: "PublicReadUploads",
          Effect: "Allow",
          Principal: { AWS: ["*"] },
          Action: ["s3:GetObject"],
          Resource: ["arn:aws:s3:::spacebook/rooms/*"],
        },
      ],
    });
    const client = fakeClient(existing);
    await ensurePublicRead(client as never, "spacebook", ["rooms/*"]);
    expect(client.calls.find((c) => c.method === "setBucketPolicy")).toBeUndefined();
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

describe("route handlers", () => {
  it("POST rejects oversized requests before parsing the body", async () => {
    const { POST } = await import("@/app/api/uploads/route");
    const req = new Request("http://x/api/uploads", {
      method: "POST",
      headers: { "content-length": String(25 * 1024 * 1024) },
      body: new Uint8Array(16),
    });
    const res = await POST(req);
    expect(res.status).toBe(413);
  });

  it("POST rejects non-multipart bodies", async () => {
    const { POST } = await import("@/app/api/uploads/route");
    const res = await POST(
      new Request("http://x/api/uploads", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: "{}",
      }),
    );
    expect(res.status).toBe(400);
  });

  it("DELETE refuses keys outside upload prefixes", async () => {
    const { DELETE } = await import("@/app/api/uploads/route");
    for (const key of ["../etc/passwd", "other/x.jpg", ""]) {
      const res = await DELETE(
        new Request(`http://x/api/uploads?key=${encodeURIComponent(key)}`),
      );
      expect(res.status).toBe(400);
    }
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
  it("uploads, reads back, then deletes an object (AC round-trip)", async () => {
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
    const key = res.body.key as string;

    try {
      // Object is stored and retrievable via presigned GET.
      const getUrl = await client.presignedGetObject(config.bucket, key, 60);
      const body = await (await fetch(getUrl)).text();
      expect(body).toBe("a,b\n1,2\n");
      await client.statObject(config.bucket, key);
    } finally {
      await deleteObject(client, config, key);
    }
    await expect(client.statObject(config.bucket, key)).rejects.toThrow();
  });

  it("room images get a publicly fetchable URL", async () => {
    const config = storageConfigFromEnv();
    const client = createStorageClient(config);
    const fd = new FormData();
    fd.set("kind", "room-image");
    fd.set(
      "file",
      new File([PNG], "room.png", { type: "image/png" }),
    );
    const res = await handleUpload(fd, { client, config });
    expect(res.status).toBe(200);
    const key = res.body.key as string;
    try {
      // The returned object URL serves the file anonymously.
      const got = await fetch(res.body.url as string);
      expect(got.status).toBe(200);
      expect(new Uint8Array(await got.arrayBuffer())).toEqual(PNG);
    } finally {
      await deleteObject(client, config, key);
    }
  });
});
