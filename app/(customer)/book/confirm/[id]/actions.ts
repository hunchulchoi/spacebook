"use server";

import { revalidatePath } from "next/cache";
import { createDb } from "@/db";
import { resendAccessPass, type ResendResult } from "@/lib/access-pass";
import { extendBooking } from "@/lib/extend-booking";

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

/** 게스트 +1시간 연장 — confirm URL 자체가 bearer 자격 (PIN과 동일 수준). */
export async function extendBookingGuestAction(input: {
  bookingId: string;
}): Promise<
  | { ok: true; newEnd: string; fee: number; totalPrice: number }
  | { ok: false; code: string; message: string }
> {
  if (
    typeof input?.bookingId !== "string" ||
    !UUID_RE.test(input.bookingId)
  ) {
    return { ok: false, code: "invalid", message: "예약을 찾을 수 없습니다" };
  }
  try {
    const res = await extendBooking(createDb(), {
      bookingId: input.bookingId,
      actor: "guest",
    });
    if (res.ok) {
      revalidatePath(`/book/confirm/${input.bookingId}`);
      return {
        ok: true,
        newEnd: res.newEnd,
        fee: res.fee,
        totalPrice: res.totalPrice,
      };
    }
    const message =
      res.code === "conflict"
        ? "다음 시간에 예약·청소 시간이 있어 연장할 수 없습니다"
        : res.code === "ended"
          ? "이미 종료된 예약입니다"
          : res.code === "closed"
            ? "영업 마감 시간까지만 이용할 수 있습니다"
            : res.code === "not_active"
              ? "진행 중인 예약만 연장할 수 있습니다"
              : "연장할 수 없습니다";
    return { ok: false, code: res.code, message };
  } catch {
    return { ok: false, code: "error", message: "일시적인 오류가 발생했습니다" };
  }
}
