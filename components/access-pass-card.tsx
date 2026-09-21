"use client";

import { useState, useTransition } from "react";
import { Toast, type ToastData } from "@/components/toast";
import { resendPassAction } from "@/app/(customer)/book/confirm/[id]/actions";

export type PassStatus = "pending" | "sent" | "failed" | "expired";

/**
 * 스마트 출입 패스 카드 (issue #21). PIN 평문은 서버가 유효 구간
 * 안에서만 prop으로 내려준다 — 클라이언트가 스스로 표시 여부를
 * 판단하지 않는다.
 */
export function AccessPassCard({
  bookingId,
  status,
  scheduledAtLabel,
  expiresAtLabel,
  pin,
}: {
  bookingId: string;
  status: PassStatus;
  scheduledAtLabel: string;
  expiresAtLabel: string;
  pin: string | null;
}) {
  const [toast, setToast] = useState<ToastData | null>(null);
  const [pending, startTransition] = useTransition();

  const resend = () => {
    startTransition(async () => {
      try {
        const res = await resendPassAction(bookingId);
        if (res.ok) {
          setToast({
            kind: res.status === "sent" ? "info" : "error",
            message:
              res.status === "sent"
                ? "입실 안내를 다시 보냈습니다"
                : "재발송에 실패했습니다",
          });
        } else if (res.code === "cooldown") {
          setToast({
            kind: "error",
            message: `${res.retryAfterSec}초 후 다시 시도해주세요`,
          });
        } else {
          setToast({ kind: "error", message: "재발송할 수 없습니다" });
        }
      } catch {
        setToast({ kind: "error", message: "재발송에 실패했습니다" });
      }
    });
  };

  return (
    <section
      aria-label="스마트 출입 패스"
      className="rounded-card border border-border bg-surface p-4"
    >
      <div className="flex items-center justify-between">
        <h2 className="text-[14px] font-semibold text-ink">스마트 출입 패스</h2>
        {status === "sent" && (
          <span className="rounded-chip bg-accent-soft px-2 py-0.5 text-[11px] font-medium text-accent">
            발송 완료
          </span>
        )}
        {status === "failed" && (
          <span className="rounded-chip bg-slot-conflict-bg px-2 py-0.5 text-[11px] font-medium text-slot-conflict-ink">
            발송 실패
          </span>
        )}
        {status === "pending" && (
          <span className="rounded-chip bg-canvas px-2 py-0.5 text-[11px] font-medium text-muted">
            발송 예정
          </span>
        )}
        {status === "expired" && (
          <span className="rounded-chip bg-canvas px-2 py-0.5 text-[11px] font-medium text-muted">
            만료
          </span>
        )}
      </div>

      {pin ? (
        <div className="mt-3 text-center">
          <p className="text-[12px] text-muted">도어락 PIN</p>
          <p className="mt-1 font-mono text-[32px] font-bold tracking-[0.3em] text-ink">
            {pin}
          </p>
          <p className="mt-1 text-[12px] text-muted">
            {expiresAtLabel}까지 유효
          </p>
        </div>
      ) : status === "pending" ? (
        <p className="mt-3 text-[13px] text-muted">
          입실 30분 전({scheduledAtLabel}) 알림톡으로 도어락 PIN이 발송됩니다.
        </p>
      ) : status === "failed" ? (
        <p className="mt-3 text-[13px] text-slot-conflict-ink">
          알림톡 발송에 실패했습니다. 재발송을 눌러 다시 시도해주세요.
        </p>
      ) : (
        <p className="mt-3 text-[13px] text-muted">
          PIN 유효 시간이 지났습니다.
        </p>
      )}

      {status === "failed" && (
        <button
          type="button"
          onClick={resend}
          disabled={pending}
          className="mt-3 h-11 w-full rounded-control bg-accent text-[15px] font-medium text-white disabled:opacity-50"
        >
          {pending ? "발송 중…" : "재발송"}
        </button>
      )}

      <Toast toast={toast} onClose={() => setToast(null)} />
    </section>
  );
}
