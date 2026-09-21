"use client";

import { useEffect, useRef } from "react";
import { useToasts, dismissToast, type ToastItem } from "@/lib/toast-store";

/** @deprecated use pushToast + ToastHost */
export interface ToastData {
  kind: "error" | "info";
  message: string;
}

function ToastView({ toast }: { toast: ToastItem }) {
  useEffect(() => {
    const t = setTimeout(() => dismissToast(toast.id), 4000);
    return () => clearTimeout(t);
  }, [toast.id]);
  return (
    <div
      role={toast.kind === "error" ? "alert" : "status"}
      className={`flex items-center gap-2 rounded-chip border px-4 py-3 text-[13px] font-medium shadow-modal ${
        toast.kind === "error"
          ? "border-slot-conflict-border bg-slot-conflict-bg text-slot-conflict-ink"
          : "border-accent bg-accent-soft text-accent"
      }`}
    >
      {toast.message}
      <button
        type="button"
        aria-label="알림 닫기"
        onClick={() => dismissToast(toast.id)}
        className="ml-1 text-[15px] leading-none opacity-60 hover:opacity-100"
      >
        ×
      </button>
    </div>
  );
}

/** Mount once per screen — renders every toast pushed to the store. */
export function ToastHost() {
  const toasts = useToasts();
  if (toasts.length === 0) return null;
  return (
    <div className="fixed right-4 top-[calc(12px+env(safe-area-inset-top))] z-50 flex max-w-[calc(100%-32px)] flex-col items-end gap-2">
      {toasts.map((t) => (
        <ToastView key={t.id} toast={t} />
      ))}
    </div>
  );
}

/** @deprecated single-toast API kept for checkout form; prefer ToastHost */
export function Toast({
  toast,
  onClose,
}: {
  toast: ToastData | null;
  onClose: () => void;
}) {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => onCloseRef.current(), 4000);
    return () => clearTimeout(t);
  }, [toast]);

  if (!toast) return null;
  return (
    <div
      role={toast.kind === "error" ? "alert" : "status"}
      className={`fixed inset-x-0 top-[calc(12px+env(safe-area-inset-top))] z-50 mx-auto w-fit max-w-[calc(100%-32px)] rounded-chip border px-4 py-3 text-[13px] font-medium shadow-modal ${
        toast.kind === "error"
          ? "border-slot-conflict-border bg-slot-conflict-bg text-slot-conflict-ink"
          : "border-accent bg-accent-soft text-accent"
      }`}
    >
      {toast.message}
    </div>
  );
}
