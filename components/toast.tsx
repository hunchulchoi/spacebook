"use client";

import { useEffect, useRef } from "react";

export interface ToastData {
  kind: "error" | "info";
  message: string;
}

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
