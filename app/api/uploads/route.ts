import { NextResponse } from "next/server";
import {
  createStorageClient,
  deleteObject,
  storageConfigFromEnv,
} from "@/lib/storage";
import { handleUpload, isDeletableKey } from "@/lib/uploads";

export const dynamic = "force-dynamic";

/** Max request size: largest kind limit + multipart overhead. */
const MAX_REQUEST_BYTES = 24 * 1024 * 1024;

/**
 * POST /api/uploads — server-proxy upload to MinIO.
 * multipart/form-data: kind=room-image|ledger-csv, file=<binary>
 * Returns { bucket, key, url }.
 */
export async function POST(req: Request) {
  // Pre-parse guard: req.formData() buffers the whole body, so reject
  // oversized requests on Content-Length before consuming them.
  const len = Number(req.headers.get("content-length") ?? 0);
  if (len > MAX_REQUEST_BYTES) {
    return NextResponse.json({ error: "request too large" }, { status: 413 });
  }
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return NextResponse.json({ error: "multipart form required" }, { status: 400 });
  }
  try {
    const config = storageConfigFromEnv();
    const res = await handleUpload(form, {
      client: createStorageClient(config),
      config,
    });
    return NextResponse.json(res.body, { status: res.status });
  } catch (e) {
    // Don't leak env names / storage internals to the client.
    console.error("upload failed:", e);
    const status =
      e instanceof Error && /env incomplete/i.test(e.message) ? 503 : 500;
    return NextResponse.json({ error: "upload failed" }, { status });
  }
}

/**
 * DELETE /api/uploads?key=<object-key> — cleanup for uploads this
 * app issued. Keys outside `rooms/`/`imports/` prefixes are refused.
 */
export async function DELETE(req: Request) {
  const key = new URL(req.url).searchParams.get("key") ?? "";
  if (!isDeletableKey(key)) {
    return NextResponse.json({ error: "key not deletable" }, { status: 400 });
  }
  try {
    const config = storageConfigFromEnv();
    await deleteObject(createStorageClient(config), config, key);
    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("delete failed:", e);
    const status =
      e instanceof Error && /env incomplete/i.test(e.message) ? 503 : 500;
    return NextResponse.json({ error: "delete failed" }, { status });
  }
}
