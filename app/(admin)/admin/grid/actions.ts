"use server";

import { createDb } from "@/db";
import { blockSlot } from "@/lib/admin-slot";
import {
  setRoomBuffer,
  emergencyBlock,
  unblockBatch,
} from "@/lib/buffer";
import { moveBooking } from "@/lib/move-booking";
import { cancelBooking } from "@/lib/cancel-booking";
import { extendBooking } from "@/lib/extend-booking";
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

/** On-site +1h extension (issue #25) — atomic, buffer-aware. */
export async function extendBookingAction(input: {
  bookingId: string;
  /** 미리보기에 표시된 종료 시각(ISO) — 중복 제출 시 +2h 적재 방지 */
  expectedEndAt?: string;
  /** 미리보기에 표시된 연장료 — 변동 시 stale */
  expectedFee?: number;
}): Promise<
  | { ok: true; newEnd: string; fee: number; totalPrice: number }
  | { ok: false; code: string; message: string }
> {
  try {
    const res = await extendBooking(createDb(), {
      bookingId: input.bookingId,
      expectedEndAt: input.expectedEndAt,
      expectedFee: input.expectedFee,
      actor: "admin",
    });
    if (res.ok) {
      return {
        ok: true,
        newEnd: res.newEnd,
        fee: res.fee,
        totalPrice: res.totalPrice,
      };
    }
    const message =
      res.code === "conflict"
        ? "다음 시간에 예약·버퍼가 있어 연장할 수 없습니다"
        : res.code === "ended"
          ? "이미 종료된 예약입니다"
          : res.code === "closed"
            ? "영업 마감 시간을 넘어 연장할 수 없습니다"
            : res.code === "not_active"
              ? "진행 중인 예약만 연장할 수 있습니다"
              : res.code === "stale"
                ? "예약이 방금 변경되었습니다 — 내용을 다시 확인해주세요"
                : "연장할 수 없습니다";
    return { ok: false, code: res.code, message };
  } catch {
    return { ok: false, code: "error", message: "일시적인 오류가 발생했습니다" };
  }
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

/** Per-room cleaning buffer: 0 / 15 / 30 minutes after each booking. */
export async function setRoomBufferAction(input: {
  roomId: string;
  minutes: number;
}): Promise<
  | { ok: true; affected: { start: number; end: number }[] }
  | { ok: false; message: string }
> {
  try {
    const res = await setRoomBuffer(createDb(), input);
    return res.ok
      ? { ok: true, affected: res.affected ?? [] }
      : { ok: false, message: "버퍼는 0/15/30분만 가능합니다" };
  } catch {
    return { ok: false, message: "일시적인 오류가 발생했습니다" };
  }
}

/** One-click emergency block: fill today's free gaps until close. */
export async function emergencyBlockAction(input: {
  roomId: string;
  reason?: string;
}): Promise<
  | {
      ok: true;
      batchId: string;
      blockedIds: string[];
      gaps: { start: number; end: number }[];
      kept: { start: number; end: number }[];
    }
  | { ok: false; message: string }
> {
  try {
    const res = await emergencyBlock(createDb(), {
      roomId: input.roomId,
      reason: input.reason,
      actor: "admin",
    });
    if (!res.ok) {
      return {
        ok: false,
        message:
          res.code === "empty"
            ? "오늘 남은 영업 시간이 없습니다"
            : res.code === "conflict"
              ? "다른 작업과 충돌했습니다 — 다시 시도해주세요"
              : "차단할 수 없습니다",
      };
    }
    return res;
  } catch {
    return { ok: false, message: "일시적인 오류가 발생했습니다" };
  }
}

/** Undo an emergency block batch — scoped to the batch's own id. */
export async function unblockBatchAction(input: {
  batchId: string;
}): Promise<{ ok: true; count: number } | { ok: false; message: string }> {
  try {
    const res = await unblockBatch(createDb(), {
      batchId: input.batchId,
      actor: "admin",
    });
    return res.ok ? res : { ok: false, message: "해제할 차단이 없습니다" };
  } catch {
    return { ok: false, message: "일시적인 오류가 발생했습니다" };
  }
}
