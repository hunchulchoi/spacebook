"use server";

import { revalidatePath } from "next/cache";
import { createDb } from "@/db";
import { resendAccessPass, type ResendResult } from "@/lib/access-pass";
import { extendBooking, verifyExtendToken } from "@/lib/extend-booking";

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

/**
 * 게스트 +1시간 연장. confirm URL이 bearer 자격이지만, 금액을 바꾸는
 * 쓰기라 단순 UUID 소지만으로는 호출할 수 없게 한다 — 페이지가 발행한
 * 서명 토큰(bookingId+endAt+fee+만료 바인딩)을 요구하고, 토큰의
 * endAt을 expectedEndAt 멱등 가드로 넘겨 재전송/이중 제출도 차단한다.
 */
export async function extendBookingGuestAction(input: {
  bookingId: string;
  endAt: string;
  fee: number;
  token: string;
}): Promise<
  | { ok: true; newEnd: string; fee: number; totalPrice: number }
  | { ok: false; code: string; message: string }
> {
  if (
    typeof input?.bookingId !== "string" ||
    !UUID_RE.test(input.bookingId) ||
    typeof input.endAt !== "string" ||
    typeof input.fee !== "number" ||
    typeof input.token !== "string" ||
    !verifyExtendToken(input.bookingId, input.endAt, input.fee, input.token)
  ) {
    return { ok: false, code: "invalid", message: "연장 정보를 확인할 수 없습니다" };
  }
  try {
    const res = await extendBooking(createDb(), {
      bookingId: input.bookingId,
      expectedEndAt: input.endAt,
      expectedFee: input.fee,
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
              : res.code === "stale"
                ? "예약이 방금 변경되었습니다 — 새로고침 후 다시 시도해주세요"
                : "연장할 수 없습니다";
    return { ok: false, code: res.code, message };
  } catch {
    return { ok: false, code: "error", message: "일시적인 오류가 발생했습니다" };
  }
}
