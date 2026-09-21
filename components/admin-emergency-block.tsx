"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  emergencyBlockAction,
  unblockBatchAction,
} from "@/app/(admin)/admin/grid/actions";

function fmtHM(ms: number): string {
  return new Intl.DateTimeFormat("ko-KR", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "Asia/Seoul",
  }).format(new Date(ms));
}

/**
 * One-click emergency block (issue #24): fills today's remaining free
 * gaps with blocked rows, leaving existing bookings intact. The result
 * view lists affected times and offers an undo that cancels the batch.
 */
export function EmergencyBlockModal({
  roomId,
  roomName,
  onClose,
}: {
  roomId: string;
  roomName: string;
  onClose: () => void;
}) {
  const router = useRouter();
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [result, setResult] = useState<{
    batchId: string;
    gaps: { start: number; end: number }[];
    kept: { start: number; end: number }[];
  } | null>(null);
  const [undone, setUndone] = useState(false);

  function submit() {
    startTransition(async () => {
      setError(null);
      const res = await emergencyBlockAction({
        roomId,
        reason: reason.trim() || undefined,
      });
      if (res.ok) {
        setResult(res);
        router.refresh();
      } else {
        setError(res.message);
      }
    });
  }

  function undo() {
    if (!result) return;
    startTransition(async () => {
      setError(null);
      const res = await unblockBatchAction({ batchId: result.batchId });
      if (res.ok) {
        setUndone(true);
        router.refresh();
      } else {
        setError(res.message);
      }
    });
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="긴급 차단"
      className="fixed inset-x-4 top-24 z-40 mx-auto max-w-sm rounded-card border border-border bg-surface p-5 shadow-modal"
    >
      <h2 className="text-[17px] font-semibold text-ink">
        {roomName} 긴급 차단
      </h2>

      {!result ? (
        <>
          <p className="mt-2 text-[13px] text-muted">
            지금부터 오늘 영업 종료까지 비어 있는 시간을 모두 차단합니다.
            기존 예약은 그대로 유지됩니다.
          </p>
          <label
            htmlFor="emg-reason"
            className="mt-3 mb-1 block text-[13px] font-medium text-ink"
          >
            사유 (선택)
          </label>
          <input
            id="emg-reason"
            type="text"
            maxLength={200}
            disabled={pending}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="예: 에어컨 고장"
            className="w-full rounded-control border border-border bg-surface px-3 py-2.5 text-[14px] text-ink focus:border-accent focus:outline-2 focus:outline-accent"
          />
          {error && (
            <p
              role="alert"
              className="mt-2 text-[13px] font-medium text-slot-conflict-ink"
            >
              {error}
            </p>
          )}
          <div className="mt-4 flex gap-2">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 rounded-control border border-border py-2.5 text-[14px] text-ink"
            >
              닫기
            </button>
            <button
              type="button"
              disabled={pending}
              onClick={submit}
              className="flex-1 rounded-control bg-slot-conflict-ink py-2.5 text-[14px] font-medium text-surface disabled:opacity-40"
            >
              {pending ? "차단 중…" : "지금 차단"}
            </button>
          </div>
        </>
      ) : undone ? (
        <>
          <p role="status" className="mt-2 text-[14px] text-ink">
            차단을 해제했습니다. 슬롯이 다시 예약 가능 상태가 됩니다.
          </p>
          <button
            type="button"
            onClick={onClose}
            className="mt-4 w-full rounded-control border border-border py-2.5 text-[14px] text-ink"
          >
            닫기
          </button>
        </>
      ) : (
        <>
          <div role="status" className="mt-2 space-y-1.5 text-[13px] text-ink">
            {result.gaps.length === 0 ? (
              <p>차단할 빈 시간이 없습니다 — 모든 시간이 예약/차단됨.</p>
            ) : (
              result.gaps.map((g) => (
                <p key={g.start}>
                  {fmtHM(g.start)}–{fmtHM(g.end)} 차단됨
                </p>
              ))
            )}
            {result.kept.length > 0 && (
              <p className="text-muted">
                기존 예약 {result.kept.length}건은 유지:{" "}
                {result.kept
                  .map((k) => `${fmtHM(k.start)}–${fmtHM(k.end)}`)
                  .join(", ")}
              </p>
            )}
          </div>
          {error && (
            <p
              role="alert"
              className="mt-2 text-[13px] font-medium text-slot-conflict-ink"
            >
              {error}
            </p>
          )}
          <div className="mt-4 flex gap-2">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 rounded-control border border-border py-2.5 text-[14px] text-ink"
            >
              닫기
            </button>
            {result.gaps.length > 0 && (
              <button
                type="button"
                disabled={pending}
                onClick={undo}
                className="flex-1 rounded-control border border-accent py-2.5 text-[14px] font-medium text-accent disabled:opacity-40"
              >
                {pending ? "해제 중…" : "되돌리기"}
              </button>
            )}
          </div>
        </>
      )}
    </div>
  );
}
