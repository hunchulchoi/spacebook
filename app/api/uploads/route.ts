import { NextResponse } from "next/server";
import {
  createStorageClient,
  deleteObject,
  storageConfigFromEnv,
} from "@/lib/storage";
import { handleUpload, isDeletableKey } from "@/lib/uploads";

export const dynamic = "force-dynamic";

/**
 * POST /api/uploads — server-proxy upload to MinIO.
 * multipart/form-data: kind=room-image|ledger-csv, file=<binary>
 * Returns { bucket, key, url }.
 */
export async function POST(req: Request) {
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
    const msg = e instanceof Error ? e.message : "upload failed";
    const status = /env incomplete/i.test(msg) ? 503 : 500;
    return NextResponse.json({ error: msg }, { status });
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
    const msg = e instanceof Error ? e.message : "delete failed";
    const status = /env incomplete/i.test(msg) ? 503 : 500;
    return NextResponse.json({ error: msg }, { status });
  }
}
