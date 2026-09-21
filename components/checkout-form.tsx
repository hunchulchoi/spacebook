"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { Toast, type ToastData } from "@/components/toast";
import { submitBooking } from "@/app/(customer)/book/[roomId]/checkout/actions";
import type { FeeBreakdown } from "@/lib/pricing";

/** crypto.randomUUID is HTTPS/localhost-only — fallback for plain-HTTP LAN */
function genKey(): string {
  if (typeof crypto !== "undefined" && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === "x" ? r : (r & 0x3) | 0x8).toString(16);
  });
}

export interface CheckoutFormProps {
  roomId: string;
  roomName: string;
  startAt: string; // ISO
  endAt: string; // ISO
  partySize: number;
  fees: FeeBreakdown;
}

function fmtRange(startIso: string, endIso: string): string {
  const d = new Intl.DateTimeFormat("ko-KR", {
    month: "long",
    day: "numeric",
    weekday: "short",
    timeZone: "Asia/Seoul",
  }).format(new Date(startIso));
  const t = new Intl.DateTimeFormat("ko-KR", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "Asia/Seoul",
  });
  const sDate = new Date(startIso);
  const eDate = new Date(endIso);
  const sameDay =
    new Intl.DateTimeFormat("ko-KR", {
      day: "numeric",
      timeZone: "Asia/Seoul",
    }).format(sDate) ===
    new Intl.DateTimeFormat("ko-KR", {
      day: "numeric",
      timeZone: "Asia/Seoul",
    }).format(eDate);
  const endLabel = `${sameDay ? "" : "익일 "}${t.format(eDate)}`;
  return `${d} ${t.format(sDate)}–${endLabel}`;
}

export function CheckoutForm({
  roomId,
  roomName,
  startAt,
  endAt,
  partySize,
  fees,
}: CheckoutFormProps) {
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [toast, setToast] = useState<ToastData | null>(null);
  const [pending, startTransition] = useTransition();
  const [idemKey] = useState(genKey);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const res = await submitBooking({
        roomId,
        startAt,
        endAt,
        partySize,
        name,
        phone,
        idempotencyKey: idemKey,
      });
      // res.ok → server action already redirected to /book/confirm/:id
      if (res.ok) return;
      if (res.code === "conflict") {
        setToast({
          kind: "error",
          message: "선택한 시간대에 예약이 생겼습니다. 시간을 다시 골라주세요.",
        });
        return;
      }
      if (res.code === "invalid") {
        const first = Object.values(res.errors)[0];
        setToast({ kind: "error", message: first ?? "입력값을 확인해주세요" });
        return;
      }
      setToast({ kind: "error", message: res.message });
    });
  }

  const inputCls =
    "w-full rounded-control border border-border bg-surface px-4 py-3 text-[15px] text-ink placeholder:text-muted focus:border-accent focus:outline-2 focus:outline-accent focus:outline-offset-0";

  return (
    <div className="space-y-6">
      <Toast toast={toast} onClose={() => setToast(null)} />

      <div>
        <Link
          href={`/book/${roomId}`}
          className="text-[13px] font-medium text-accent"
        >
          ← 시간 다시 선택
        </Link>
        <h1 className="mt-1 text-[22px] font-semibold text-ink">
          예약 정보 입력
        </h1>
        <p className="mt-1 text-[13px] text-muted">{roomName}</p>
      </div>

      <section
        aria-label="예약 요약"
        className="rounded-card border border-border bg-surface p-4"
      >
        <dl className="space-y-2 text-[14px]">
          <div className="flex justify-between">
            <dt className="text-muted">일시</dt>
            <dd className="font-medium text-ink">{fmtRange(startAt, endAt)}</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-muted">인원</dt>
            <dd className="font-medium text-ink">{partySize}명</dd>
          </div>
          <div className="flex justify-between border-t border-border pt-2">
            <dt className="text-muted">이용료</dt>
            <dd className="font-medium text-ink">
              {fees.subtotal.toLocaleString("ko-KR")}원
            </dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-muted">청소비</dt>
            <dd className="font-medium text-ink">
              {fees.cleaningFee.toLocaleString("ko-KR")}원
            </dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-muted">서비스 수수료</dt>
            <dd className="font-medium text-ink">
              {fees.serviceFee.toLocaleString("ko-KR")}원
            </dd>
          </div>
          {fees.discount > 0 && (
            <div className="flex justify-between">
              <dt className="text-muted">장시간 할인 (7h+)</dt>
              <dd className="font-medium text-accent">
                −{fees.discount.toLocaleString("ko-KR")}원
              </dd>
            </div>
          )}
          <div className="flex justify-between border-t border-border pt-2">
            <dt className="text-muted">결제 금액</dt>
            <dd className="text-[16px] font-semibold text-accent">
              {fees.total.toLocaleString("ko-KR")}원
            </dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-muted">1인당 부담</dt>
            <dd className="font-medium text-ink">
              {fees.perPerson.toLocaleString("ko-KR")}원
              <span className="ml-1 text-[12px] text-muted">
                (원 단위 반올림)
              </span>
            </dd>
          </div>
        </dl>
      </section>

      <form onSubmit={submit} className="space-y-4">
        <div>
          <label
            htmlFor="checkout-name"
            className="mb-1.5 block text-[13px] font-medium text-ink"
          >
            이름
          </label>
          <input
            id="checkout-name"
            name="name"
            type="text"
            required
            disabled={pending}
            minLength={2}
            autoComplete="name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className={inputCls}
            placeholder="예약자 이름"
          />
        </div>
        <div>
          <label
            htmlFor="checkout-phone"
            className="mb-1.5 block text-[13px] font-medium text-ink"
          >
            휴대폰 번호
          </label>
          <input
            id="checkout-phone"
            name="phone"
            type="tel"
            required
            disabled={pending}
            autoComplete="tel"
            inputMode="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            className={inputCls}
            placeholder="010-0000-0000"
          />
        </div>
        <button
          type="submit"
          disabled={pending}
          className="h-13 w-full rounded-control bg-accent py-3.5 text-[16px] font-semibold text-surface transition-colors hover:bg-accent-hover disabled:opacity-40"
        >
          {pending
            ? "결제 처리 중…"
            : `₩${fees.total.toLocaleString("ko-KR")} 결제하기`}
        </button>
        <p className="text-center text-[12px] text-muted">
          데모 결제 — 실제 청구되지 않습니다
        </p>
      </form>
    </div>
  );
}
