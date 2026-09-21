"use server";

import { createDb } from "@/db";
import {
  requestLookupCode,
  verifyLookupCode,
  type RequestCodeResult,
  type VerifyCodeResult,
} from "@/lib/lookup";

/** Mock SMS delivery — devCode is surfaced only outside production. */
export async function requestCode(phone: string): Promise<RequestCodeResult> {
  if (typeof phone !== "string") return { ok: false, code: "invalid" };
  const res = await requestLookupCode(createDb(), phone);
  if (res.ok && process.env.NODE_ENV === "production") {
    return { ok: true, devCode: "" };
  }
  return res;
}

export async function verifyCode(
  phone: string,
  code: string,
): Promise<VerifyCodeResult> {
  if (typeof phone !== "string" || typeof code !== "string") {
    return { ok: false, code: "invalid" };
  }
  return verifyLookupCode(createDb(), phone, code);
}
