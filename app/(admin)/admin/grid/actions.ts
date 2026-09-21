"use server";

import { createDb } from "@/db";
import { blockSlot } from "@/lib/admin-slot";
import { moveBooking } from "@/lib/move-booking";
import { cancelBooking } from "@/lib/cancel-booking";
import { createBooking } from "@/lib/create-booking";
import type { CheckoutInput } from "@/lib/checkout";

export type AdminBlockResult =
  | { ok: true }
  | { ok: false; message: string };

/** Admin-side booking create (no payment); stays on grid. */
export async function adminCreateBooking(
  input: CheckoutInput,
): Promise<AdminBlockResult> {
  // admin bookings may be 1h — the 2h minimum is a customer-facing rule
  const res = await createBooking(createDb(), input, {
    minHoursMs: 3600_000,
  });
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

/** Move/resize a booking — recalculates price, stamps audit fields. */
export async function moveBookingAction(input: {
  bookingId: string;
  startAt: string; // ISO
  endAt: string; // ISO
}): Promise<AdminBlockResult> {
  const res = await moveBooking(createDb(), {
    bookingId: input.bookingId,
    startAt: new Date(input.startAt),
    endAt: new Date(input.endAt),
    actor: "admin",
  });
  if (res.ok) return { ok: true };
  return {
    ok: false,
    message:
      res.code === "conflict"
        ? "해당 시간에 예약이 이미 있습니다"
        : res.code === "not_found"
          ? "예약을 찾을 수 없습니다"
          : "이동할 수 없습니다",
  };
}

/** Cancel a booking — releases the slot, returns applied refund tier. */
export async function cancelBookingAction(input: {
  bookingId: string;
}): Promise<
  | { ok: true; refundRate: number; refundAmount: number }
  | { ok: false; message: string }
> {
  try {
    const res = await cancelBooking(createDb(), {
      bookingId: input.bookingId,
      actor: "admin",
    });
    if (res.ok) {
      return {
        ok: true,
        refundRate: res.refundRate,
        refundAmount: res.refundAmount,
      };
    }
    return {
      ok: false,
      message:
        res.code === "not_found"
          ? "이미 취소되었거나 없는 예약입니다"
          : res.code === "ended"
            ? "이미 종료된 예약은 취소할 수 없습니다"
            : "취소할 수 없습니다",
    };
  } catch {
    return { ok: false, message: "일시적인 오류가 발생했습니다" };
  }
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
