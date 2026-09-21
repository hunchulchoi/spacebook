"use server";

import { createDb } from "@/db";
import { blockSlot } from "@/lib/admin-slot";
import { createBooking } from "@/lib/create-booking";
import type { CheckoutInput } from "@/lib/checkout";

export type AdminBlockResult =
  | { ok: true }
  | { ok: false; message: string };

/** Admin-side booking create (no payment); stays on grid. */
export async function adminCreateBooking(
  input: CheckoutInput,
): Promise<AdminBlockResult> {
  const res = await createBooking(createDb(), input);
  if (res.ok) return { ok: true };
  if (res.code === "conflict") {
    return { ok: false, message: "해당 시간에 예약이 이미 있습니다" };
  }
  if (res.code === "invalid") {
    return {
      ok: false,
      message: Object.values(res.errors)[0] ?? "입력값을 확인해주세요",
    };
  }
  return { ok: false, message: res.message };
}

export async function createBlock(input: {
  roomId: string;
  startAt: string; // ISO
  endAt: string; // ISO
}): Promise<AdminBlockResult> {
  const s = Date.parse(input.startAt);
  const e = Date.parse(input.endAt);
  if (!Number.isFinite(s) || !Number.isFinite(e) || e <= s) {
    return { ok: false, message: "시간이 올바르지 않습니다" };
  }
  const res = await blockSlot(createDb(), {
    roomId: input.roomId,
    startAt: new Date(s),
    endAt: new Date(e),
  });
  if (!res.ok) {
    return {
      ok: false,
      message:
        res.code === "conflict"
          ? "해당 시간에 예약이 이미 있습니다"
          : "생성할 수 없습니다",
    };
  }
  return { ok: true };
}
