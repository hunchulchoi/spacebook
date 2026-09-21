"use client";

import { useSyncExternalStore } from "react";

export interface ToastItem {
  id: number;
  kind: "error" | "info";
  message: string;
}

let toasts: ToastItem[] = [];
let seq = 0;
const EMPTY: ToastItem[] = [];
const listeners = new Set<() => void>();

function emit() {
  for (const fn of listeners) fn();
}

/** Shared in-app toast store — any component can push, one host renders. */
export function pushToast(t: Omit<ToastItem, "id">): number {
  const id = ++seq;
  toasts = [...toasts, { ...t, id }];
  emit();
  return id;
}

export function dismissToast(id: number) {
  toasts = toasts.filter((t) => t.id !== id);
  emit();
}

export function useToasts(): ToastItem[] {
  return useSyncExternalStore(
    (fn) => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    () => toasts,
    () => EMPTY,
  );
}
