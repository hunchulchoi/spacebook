"use client";

import { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { Toast, type ToastData } from "@/components/toast";
import {
  BOOKING_STATUS_LABEL,
  formatKst,
} from "@/lib/booking-labels";
import type { LookupBooking } from "@/lib/lookup";
import {
  requestCode,
  verifyCode,
} from "@/app/(customer)/book/lookup/actions";
import type { BookingStatus } from "@/db/schema";

const inputCls =
  "w-full rounded-control border border-border bg-surface px-4 py-3 text-[15px] text-ink placeholder:text-muted focus:border-accent focus:outline-2 focus:outline-accent focus:outline-offset-0";

const BADGE: Record<BookingStatus, string> = {
  confirmed:
    "border-slot-booked-border bg-slot-booked-bg text-slot-booked-ink",
  in_use: "border-slot-inuse-border bg-slot-inuse-bg text-slot-inuse-ink",
  cancelled: "border-border bg-buffer text-muted",
  blocked: "border-border bg-buffer text-muted",
};

function maskPhone(p: string) {
  const d = p.replace(/[^0-9]/g, "");
  return d.length >= 8 ? `${d.slice(0, 3)}-****-${d.slice(-4)}` : "***";
}

function BookingCard({ b }: { b: LookupBooking }) {
  return (
    <li className="rounded-card border border-border bg-surface p-4 shadow-card">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-[15px] font-semibold text-ink">
            {b.branchName} · {b.roomName}
          </p>
          <p className="mt-0.5 text-[13px] text-muted">
            {formatKst(new Date(b.startAt))} ~{" "}
            {formatKst(new Date(b.endAt)).slice(11)} · {b.partySize}명 ·{" "}
            {b.guestName}
          </p>
        </div>
        <span
          className={`shrink-0 rounded-chip border px-2 py-0.5 text-[12px] font-medium ${BADGE[b.status as BookingStatus] ?? BADGE.cancelled}`}
        >
          {BOOKING_STATUS_LABEL[b.status as BookingStatus] ?? b.status}
        </span>
      </div>
      <div className="mt-2 flex items-center justify-between border-t border-border pt-2">
        <span className="text-[13px] text-muted">결제 금액</span>
        <span className="text-[15px] font-semibold text-accent">
          {b.totalPrice.toLocaleString("ko-KR")}원
        </span>
      </div>
      {b.status === "confirmed" && (
        <Link
          href={`/book/confirm/${b.id}`}
          className="mt-2 block text-[13px] font-medium text-accent"
        >
          예약 상세 보기 →
        </Link>
      )}
    </li>
  );
}

export function LookupForm() {
  const [step, setStep] = useState<"phone" | "code" | "done">("phone");
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [devCode, setDevCode] = useState("");
  const [cooldown, setCooldown] = useState(0);
  const [attemptsLeft, setAttemptsLeft] = useState<number | null>(null);
  const [bookings, setBookings] = useState<LookupBooking[]>([]);
  const [toast, setToast] = useState<ToastData | null>(null);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setInterval(() => setCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => clearInterval(t);
  }, [cooldown]);

  function send() {
    startTransition(async () => {
      const res = await requestCode(phone);
      if (!res.ok) {
        setToast({
          kind: "error",
          message:
            res.code === "cooldown"
              ? `잠시 후 다시 시도해주세요 (${res.retryAfterSec}초)`
              : "휴대폰 번호 형식이 올바르지 않습니다",
        });
        if (res.code === "cooldown" && res.retryAfterSec) {
          setCooldown(res.retryAfterSec);
          setStep("code");
        }
        return;
      }
      setDevCode(res.devCode);
      setCooldown(60);
      setAttemptsLeft(null);
      setStep("code");
      setToast({
        kind: "info",
        message: "인증 코드를 발송했습니다 (5분간 유효)",
      });
    });
  }

  function verify(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const res = await verifyCode(phone, code);
      if (!res.ok) {
        setAttemptsLeft(res.attemptsLeft ?? null);
        setToast({
          kind: "error",
          message:
            res.attemptsLeft != null && res.attemptsLeft > 0
              ? `인증에 실패했습니다 (남은 시도 ${res.attemptsLeft}회)`
              : "인증에 실패했습니다. 코드를 다시 받아주세요.",
        });
        return;
      }
      setBookings(res.bookings);
      setStep("done");
    });
  }

  return (
    <div>
      <Toast toast={toast} onClose={() => setToast(null)} />

      {step === "phone" && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            send();
          }}
          className="space-y-4"
        >
          <div>
            <label
              htmlFor="lookup-phone"
              className="mb-1.5 block text-[13px] font-medium text-ink"
            >
              예약 시 입력한 휴대폰 번호
            </label>
            <input
              id="lookup-phone"
              type="tel"
              required
              autoComplete="tel"
              inputMode="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className={inputCls}
              placeholder="010-0000-0000"
            />
            <p className="mt-1 text-[12px] text-muted">
              {maskPhone(phone)} 형식으로 확인됩니다 · 회원가입 없이 조회됩니다
            </p>
          </div>
          <button
            type="submit"
            disabled={pending}
            className="h-13 w-full rounded-control bg-accent py-3.5 text-[16px] font-semibold text-surface transition-colors hover:bg-accent-hover disabled:opacity-40"
          >
            {pending ? "발송 중…" : "인증 코드 받기"}
          </button>
        </form>
      )}

      {step === "code" && (
        <form onSubmit={verify} className="space-y-4">
          <div>
            <label
              htmlFor="lookup-code"
              className="mb-1.5 block text-[13px] font-medium text-ink"
            >
              {maskPhone(phone)}로 발송된 6자리 코드
            </label>
            <input
              id="lookup-code"
              type="text"
              required
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
              className={`${inputCls} text-center text-[20px] tracking-[0.4em]`}
              placeholder="••••••"
            />
            {devCode && (
              <p className="mt-1 text-[12px] text-muted">
                개발용 mock SMS — 코드:{" "}
                <span className="font-mono font-medium">{devCode}</span>
              </p>
            )}
            {attemptsLeft !== null && attemptsLeft === 0 && (
              <p className="mt-1 text-[12px] text-slot-conflict-ink">
                시도 횟수를 초과했습니다. 코드를 다시 받아주세요.
              </p>
            )}
          </div>
          <button
            type="submit"
            disabled={pending || code.length !== 6}
            className="h-13 w-full rounded-control bg-accent py-3.5 text-[16px] font-semibold text-surface transition-colors hover:bg-accent-hover disabled:opacity-40"
          >
            {pending ? "확인 중…" : "예약 조회"}
          </button>
          <div className="flex items-center justify-between text-[13px]">
            <button
              type="button"
              onClick={() => setStep("phone")}
              className="text-muted"
            >
              ← 번호 다시 입력
            </button>
            <button
              type="button"
              onClick={send}
              disabled={cooldown > 0 || pending}
              className="font-medium text-accent disabled:text-muted"
            >
              {cooldown > 0 ? `재발송 (${cooldown}초)` : "코드 재발송"}
            </button>
          </div>
        </form>
      )}

      {step === "done" && (
        <div>
          <p className="mb-3 text-[14px] text-muted">
            {maskPhone(phone)} · 예약 {bookings.length}건
          </p>
          {bookings.length === 0 ? (
            <div className="rounded-card border border-border bg-surface p-6 text-center shadow-card">
              <p className="text-[14px] text-muted">
                이 번호로 된 예약이 없습니다
              </p>
              <Link
                href="/book"
                className="mt-3 inline-block text-[14px] font-medium text-accent"
              >
                새로 예약하기 →
              </Link>
            </div>
          ) : (
            <ul className="space-y-3">
              {bookings.map((b) => (
                <BookingCard key={b.id} b={b} />
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
