"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { extendBookingGuestAction } from "@/app/(customer)/book/confirm/[id]/actions";

export interface ExtendPreview {
  /** ISO string — 현재 종료 시각(expectedEndAt 멱등 가드) */
  endAt: string;
  /** ISO string — 확정 시 새 종료 시각 */
  newEnd: string;
  /** 1시간 연장 추가 요금 (보증금 재과금 없음) */
  fee: number;
  bufferMin: number;
  /** 서버 발행 서명 토큰 — bookingId+endAt+fee+만료 바인딩 */
  token: string;
}

/**
 * 게스트용 +1시간 연장 카드 (issue #25). 서버가 extensionInfo로 미리
 * 자격을 판정해 preview를 내려주고, 확정 시 extendBooking이 트랜잭션
 * 안에서 재검증한다. 실패는 인라인으로 표시 — 네이티브 다이얼로그 없음.
 */
export function ExtendCard({
  bookingId,
  preview,
  endLabel,
}: {
  bookingId: string;
  preview: ExtendPreview | null;
  endLabel: string;
}) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const newEndLabel = preview
    ? new Intl.DateTimeFormat("ko-KR", {
        month: "long",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
        timeZone: "Asia/Seoul",
      }).format(new Date(preview.newEnd))
    : "";

  if (done) {
    return (
      <section
        aria-label="연장 완료"
        className="rounded-card border border-slot-available-border bg-slot-available-bg p-4 text-center"
      >
        <p className="text-[14px] font-medium text-slot-available-ink">
          1시간 연장됐습니다 · 종료 {done}
        </p>
      </section>
    );
  }

  return (
    <section
      aria-label="시간 연장"
      className="rounded-card border border-border bg-surface p-4"
    >
      <h2 className="text-[15px] font-semibold text-ink">이용 시간 연장</h2>
      {preview ? (
        <>
          {!confirming ? (
            <button
              type="button"
              onClick={() => {
                setError(null);
                setConfirming(true);
              }}
              className="mt-3 w-full rounded-control border border-accent bg-accent-soft py-2.5 text-[14px] font-medium text-accent"
            >
              +1시간 연장 · {preview.fee.toLocaleString("ko-KR")}원
            </button>
          ) : (
            <div className="mt-3">
              <dl className="space-y-1.5 text-[13px]">
                <div className="flex justify-between">
                  <dt className="text-muted">현재 종료</dt>
                  <dd className="font-medium text-ink">{endLabel}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-muted">새 종료</dt>
                  <dd className="font-medium text-accent">{newEndLabel}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-muted">추가 요금</dt>
                  <dd className="font-semibold text-ink">
                    +{preview.fee.toLocaleString("ko-KR")}원
                  </dd>
                </div>
              </dl>
              {preview.bufferMin > 0 && (
                <p className="mt-2 text-[12px] text-muted">
                  청소 버퍼 {preview.bufferMin}분을 포함해 다음 예약과
                  충돌이 없는지 확인됩니다
                </p>
              )}
              {error && (
                <p
                  role="alert"
                  className="mt-2 rounded-chip border border-slot-conflict-border bg-slot-conflict-bg px-3 py-2 text-[13px] text-slot-conflict-ink"
                >
                  {error}
                </p>
              )}
              <div className="mt-3 flex gap-2">
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => setConfirming(false)}
                  className="flex-1 rounded-control border border-border py-2.5 text-[13px] text-ink disabled:opacity-40"
                >
                  돌아가기
                </button>
                <button
                  type="button"
                  disabled={pending}
                  onClick={() =>
                    startTransition(async () => {
                      if (!preview) return;
                      const res = await extendBookingGuestAction({
                        bookingId,
                        endAt: preview.endAt,
                        fee: preview.fee,
                        token: preview.token,
                      });
                      if (res.ok) {
                        setDone(
                          new Intl.DateTimeFormat("ko-KR", {
                            hour: "2-digit",
                            minute: "2-digit",
                            hour12: false,
                            timeZone: "Asia/Seoul",
                          }).format(new Date(res.newEnd)),
                        );
                        router.refresh();
                      } else {
                        // 확인 폼을 닫지 않고 인라인으로 표시한다
                        setError(res.message);
                        router.refresh();
                      }
                    })
                  }
                  className="flex-1 rounded-control bg-accent py-2.5 text-[13px] font-medium text-surface disabled:opacity-40"
                >
                  {pending ? "연장 중…" : "연장 확정"}
                </button>
              </div>
            </div>
          )}
        </>
      ) : (
        <p className="mt-2 text-[13px] text-muted">
          지금은 연장할 수 없습니다 — 다음 시간에 예약이 있거나 영업 마감
          이후입니다
        </p>
      )}
    </section>
  );
}
