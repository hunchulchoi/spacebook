"use server";

import { revalidatePath } from "next/cache";
import { createDb } from "@/db";
import { resendAccessPass, type ResendResult } from "@/lib/access-pass";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** 게스트 재발송 — 쿨다운·감사는 resendAccessPass가 보장한다. */
export async function resendPassAction(
  bookingId: string,
): Promise<ResendResult> {
  if (typeof bookingId !== "string" || !UUID_RE.test(bookingId)) {
    return { ok: false, code: "no_pass" };
  }
  const res = await resendAccessPass(createDb(), bookingId, "guest");
  revalidatePath(`/book/confirm/${bookingId}`);
  return res;
}
