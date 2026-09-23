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
import { formatBranchKoreanName } from "@/lib/branches";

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
            {formatBranchKoreanName(b.branchName)} · {b.roomName}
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
  const [sentPhone, setSentPhone] = useState("");
  const [code, setCode] = useState("");
  const [devCode, setDevCode] = useState("");
  const [cooldownUntil, setCooldownUntil] = useState(0);
  const [now, setNow] = useState(0);
  const [bookings, setBookings] = useState<LookupBooking[]>([]);
  const [toast, setToast] = useState<ToastData | null>(null);
  const [pending, startTransition] = useTransition();

  // Derived from wall-clock so backgrounded tabs can't drift the timer.
  // `now` ticks via the effect below; Date.now() floor covers first render.
  const cooldown = Math.max(
    0,
    Math.ceil((cooldownUntil - Math.max(now, Date.now())) / 1000),
  );

  useEffect(() => {
    if (cooldownUntil <= Date.now()) return;
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [cooldownUntil]);

  function send() {
    const submitted = phone;
    startTransition(async () => {
      try {
        const res = await requestCode(submitted);
        if (!res.ok) {
          setToast({
            kind: "error",
            message:
              res.code === "cooldown"
                ? `잠시 후 다시 시도해주세요 (${res.retryAfterSec}초)`
                : "휴대폰 번호 형식이 올바르지 않습니다",
          });
          if (res.code === "cooldown" && res.retryAfterSec) {
            setSentPhone(submitted);
            setCooldownUntil(Date.now() + res.retryAfterSec * 1000);
            setStep("code");
          }
          return;
        }
        setSentPhone(submitted);
        setDevCode(res.devCode);
        setCode("");
        setCooldownUntil(Date.now() + 60 * 1000);
        setStep("code");
        setToast({
          kind: "info",
          message: "인증 코드를 발송했습니다 (5분간 유효)",
        });
      } catch {
        setToast({ kind: "error", message: "발송에 실패했습니다" });
      }
    });
  }

  function verify(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      try {
        const res = await verifyCode(sentPhone, code);
        if (!res.ok) {
          setToast({
            kind: "error",
            message: "인증에 실패했습니다. 코드를 다시 확인해주세요.",
          });
          return;
        }
        setBookings(res.bookings);
        setStep("done");
      } catch {
        setToast({ kind: "error", message: "조회에 실패했습니다" });
      }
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
              disabled={pending}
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
              {maskPhone(sentPhone)}로 발송된 6자리 코드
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
              disabled={pending}
              className={`${inputCls} text-center text-[20px] tracking-[0.4em]`}
              placeholder="••••••"
            />
            {devCode && (
              <p className="mt-1 text-[12px] text-muted">
                개발용 mock SMS — 코드:{" "}
                <span className="font-mono font-medium">{devCode}</span>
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
              onClick={() => {
                setStep("phone");
                setCode("");
                setDevCode("");
              }}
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
            {maskPhone(sentPhone)} · 예약 {bookings.length}건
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
          <button
            type="button"
            onClick={() => {
              setStep("phone");
              setCode("");
              setDevCode("");
              setBookings([]);
            }}
            className="mt-4 text-[13px] text-muted"
          >
            ← 다른 번호로 조회
          </button>
        </div>
      )}
    </div>
  );
}
