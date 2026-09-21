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
  return verifyLookupCode(createDb(), phone, code);
}
