"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  adminCreateBooking,
  createBlock,
} from "@/app/(admin)/admin/grid/actions";

function genKey(): string {
  if (typeof crypto !== "undefined" && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === "x" ? r : (r & 0x3) | 0x8).toString(16);
  });
}

function fmtHM(ms: number): string {
  return new Intl.DateTimeFormat("ko-KR", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "Asia/Seoul",
  }).format(new Date(ms));
}

export function AdminCreateModal({
  roomId,
  roomName,
  startMs,
  dayEndMs,
  capacity,
  onClose,
}: {
  roomId: string;
  roomName: string;
  startMs: number;
  dayEndMs: number;
  capacity: number;
  onClose: () => void;
}) {
  const router = useRouter();
  const [kind, setKind] = useState<"booking" | "block">("booking");
  const [endIdx, setEndIdx] = useState(0);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [party, setParty] = useState(1);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [idemKey] = useState(genKey);

  // end options: 30-min steps to close; block min 30min, booking min 1h
  const minDur = kind === "block" ? 1800_000 : 3600_000;
  const endOptions: number[] = [];
  for (let t = startMs + minDur; t <= dayEndMs; t += 1800_000) {
    endOptions.push(t);
  }
  const endMs =
    endOptions[Math.min(endIdx, endOptions.length - 1)] ?? startMs + minDur;

  function submit(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const res =
        kind === "block"
          ? await createBlock({
              roomId,
              startAt: new Date(startMs).toISOString(),
              endAt: new Date(endMs).toISOString(),
            })
          : await adminCreateBooking({
              roomId,
              startAt: new Date(startMs).toISOString(),
              endAt: new Date(endMs).toISOString(),
              partySize: party,
              name,
              phone,
              idempotencyKey: idemKey,
            });
      if (res.ok) {
        router.refresh();
        onClose();
      } else {
        setError(res.message);
      }
    });
  }

  const inputCls =
    "w-full rounded-control border border-border bg-surface px-3 py-2.5 text-[14px] text-ink focus:border-accent focus:outline-2 focus:outline-accent";

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="슬롯 생성"
      className="fixed inset-x-4 top-24 z-40 mx-auto max-w-sm rounded-card border border-border bg-surface p-5 shadow-modal"
    >
      <h2 className="text-[17px] font-semibold text-ink">
        {roomName} · {fmtHM(startMs)}~
      </h2>

      <div
        role="group"
        aria-label="생성 종류"
        className="mt-3 flex gap-2"
      >
        {(
          [
            ["booking", "예약"],
            ["block", "차단"],
          ] as const
        ).map(([k, label]) => (
          <button
            key={k}
            type="button"
            aria-pressed={kind === k}
            onClick={() => {
              setKind(k);
              setError(null);
              setEndIdx(0);
            }}
            className={`min-h-[40px] flex-1 rounded-chip border text-[13px] font-medium ${
              kind === k
                ? "border-accent bg-accent-soft text-accent"
                : "border-border bg-surface text-muted"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <form onSubmit={submit} className="mt-4 space-y-3">
        <div>
          <label
            htmlFor="acm-end"
            className="mb-1 block text-[13px] font-medium text-ink"
          >
            종료 시간
          </label>
          <select
            id="acm-end"
            value={endIdx}
            onChange={(e) => setEndIdx(Number(e.target.value))}
            className={inputCls}
          >
            {endOptions.map((t, i) => (
              <option key={t} value={i}>
                {fmtHM(t)}
              </option>
            ))}
          </select>
        </div>

        {kind === "booking" && (
          <>
            <div>
              <label
                htmlFor="acm-name"
                className="mb-1 block text-[13px] font-medium text-ink"
              >
                예약자 이름
              </label>
              <input
                id="acm-name"
                type="text"
                required
                minLength={2}
                disabled={pending}
                value={name}
                onChange={(e) => setName(e.target.value)}
                className={inputCls}
              />
            </div>
            <div>
              <label
                htmlFor="acm-phone"
                className="mb-1 block text-[13px] font-medium text-ink"
              >
                휴대폰 번호
              </label>
              <input
                id="acm-phone"
                type="tel"
                required
                disabled={pending}
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className={inputCls}
                placeholder="010-0000-0000"
              />
            </div>
            <div>
              <label
                htmlFor="acm-party"
                className="mb-1 block text-[13px] font-medium text-ink"
              >
                인원 (최대 {capacity}명)
              </label>
              <input
                id="acm-party"
                type="number"
                min={1}
                max={capacity}
                required
                disabled={pending}
                value={party}
                onChange={(e) => setParty(Number(e.target.value))}
                className={inputCls}
              />
            </div>
          </>
        )}

        {error && (
          <p role="alert" className="text-[13px] font-medium text-slot-conflict-ink">
            {error}
          </p>
        )}

        <div className="flex gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 rounded-control border border-border py-2.5 text-[14px] text-ink"
          >
            닫기
          </button>
          <button
            type="submit"
            disabled={pending}
            className="flex-1 rounded-control bg-accent py-2.5 text-[14px] font-medium text-surface disabled:opacity-40"
          >
            {pending ? "생성 중…" : kind === "block" ? "차단하기" : "예약 생성"}
          </button>
        </div>
      </form>
    </div>
  );
}
