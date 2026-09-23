"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Search, X } from "lucide-react";
import {
  ROOM_TYPES,
  formatDateInput,
  parseKstDayStartMs,
  roomTypeLabel,
} from "@/lib/room-search";

export interface RoomSearchResult {
  id: string;
  name: string;
  type: string;
  capacity: number;
  sizeM2: number;
  hourlyPrice: number;
  photoUrl: string | null;
  amenities: string[];
  branchName: string;
  branchSlug: string | null;
  available: boolean | null;
}

const PARTY_OPTIONS = [1, 2, 3, 4, 5, 6, 8, 10, 12];

function todayKstInput(): string {
  const kst = new Date(Date.now() + 9 * 3600_000);
  return kst.toISOString().slice(0, 10);
}

const FOCUS =
  "focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2";

export function HeaderSearch() {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [type, setType] = useState("");
  const [party, setParty] = useState("");
  const [date, setDate] = useState(todayKstInput);
  const [rooms, setRooms] = useState<RoomSearchResult[] | null>(null);
  const [loading, setLoading] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Close on Escape / outside click; autofocus the keyword field.
  useEffect(() => {
    if (!open) return;
    inputRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    const onPointer = (e: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointer);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointer);
    };
  }, [open]);

  // The date field accepts typed yyyy-mm-dd only — a partial or
  // impossible date is invalid and drops the filter (all dates shown).
  const dateValid = parseKstDayStartMs(date) !== null;

  // Debounced cross-branch search — refetches on any filter change.
  useEffect(() => {
    if (!open) return;
    setLoading(true);
    const t = window.setTimeout(() => {
      const params = new URLSearchParams();
      if (q.trim()) params.set("q", q.trim());
      if (type) params.set("type", type);
      if (party) params.set("party", party);
      if (dateValid) params.set("date", date);
      fetch(`/api/rooms/search?${params}`, { cache: "no-store" })
        .then((res) => (res.ok ? res.json() : Promise.reject()))
        .then((data: { rooms: RoomSearchResult[] }) => {
          setRooms(data.rooms);
          setLoading(false);
        })
        .catch(() => {
          setRooms([]);
          setLoading(false);
        });
    }, 250);
    return () => window.clearTimeout(t);
  }, [open, q, type, party, date, dateValid]);

  const close = useCallback(() => setOpen(false), []);

  return (
    <div ref={rootRef} className="relative flex items-center">
      <button
        type="button"
        aria-label="연습실 검색"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className={`flex h-10 items-center justify-center gap-1.5 rounded-chip text-muted transition-colors hover:bg-canvas hover:text-ink ${
          open
            ? "w-10"
            : "w-10 sm:w-44 sm:border sm:border-border sm:bg-canvas sm:px-3 sm:justify-start"
        } ${FOCUS}`}
      >
        {open ? (
          <X className="h-5 w-5 shrink-0" aria-hidden />
        ) : (
          <Search className="h-5 w-5 shrink-0" aria-hidden />
        )}
        <span
          aria-hidden="true"
          className={`truncate text-[13px] ${open ? "hidden" : "hidden sm:inline"}`}
        >
          연습실 검색
        </span>
      </button>

      {open && (
        <div
          role="search"
          aria-label="연습실 검색"
          className="fixed inset-x-0 top-14 z-20 border-b border-border bg-surface shadow-modal sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mt-2 sm:w-[520px] sm:rounded-card sm:border"
        >
          <div className="mx-auto max-w-[1280px] space-y-3 p-4">
            <input
              ref={inputRef}
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="연습실 이름 검색"
              aria-label="검색어"
              className={`w-full rounded-chip border border-border bg-canvas px-3 py-2.5 text-[14px] text-ink placeholder:text-muted ${FOCUS}`}
            />
            <div className="flex flex-wrap gap-2">
              <select
                aria-label="종류"
                value={type}
                onChange={(e) => setType(e.target.value)}
                className={`min-h-[40px] rounded-chip border border-border bg-surface px-2.5 text-[13px] text-ink ${FOCUS}`}
              >
                <option value="">종류 전체</option>
                {ROOM_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {roomTypeLabel(t)}
                  </option>
                ))}
              </select>
              <select
                aria-label="인원"
                value={party}
                onChange={(e) => setParty(e.target.value)}
                className={`min-h-[40px] rounded-chip border border-border bg-surface px-2.5 text-[13px] text-ink ${FOCUS}`}
              >
                <option value="">인원 전체</option>
                {PARTY_OPTIONS.map((n) => (
                  <option key={n} value={n}>
                    {n}명 이상
                  </option>
                ))}
              </select>
              <input
                type="text"
                inputMode="numeric"
                aria-label="날짜"
                aria-invalid={!dateValid}
                value={date}
                onChange={(e) => setDate(formatDateInput(e.target.value))}
                placeholder="YYYY-MM-DD"
                maxLength={10}
                className={`min-h-[40px] w-32 rounded-chip border bg-surface px-2.5 text-[13px] text-ink placeholder:text-muted ${FOCUS} ${
                  dateValid ? "border-border" : "border-slot-conflict-border"
                }`}
              />
            </div>
            {!dateValid && (
              <p role="status" className="text-[12px] text-slot-conflict-ink">
                날짜 형식: YYYY-MM-DD
              </p>
            )}

            <ul
              role="list"
              aria-label="검색 결과"
              aria-busy={loading}
              className="max-h-[60vh] divide-y divide-border overflow-y-auto"
            >
              {rooms === null ? (
                <li className="py-6 text-center text-[13px] text-muted">
                  {loading ? "검색 중…" : ""}
                </li>
              ) : rooms.length === 0 ? (
                <li className="py-6 text-center text-[13px] text-muted">
                  검색 결과가 없습니다
                </li>
              ) : (
                rooms.map((r) => (
                  <li key={r.id}>
                    <Link
                      href={`/branch/${encodeURIComponent(r.branchSlug ?? "")}?room=${r.id}`}
                      onClick={close}
                      className={`flex items-center gap-3 py-2.5 transition-colors hover:bg-canvas ${FOCUS}`}
                    >
                      {r.photoUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={r.photoUrl}
                          alt=""
                          aria-hidden="true"
                          className="h-12 w-16 shrink-0 rounded-chip object-cover"
                          loading="lazy"
                          decoding="async"
                        />
                      ) : (
                        <div
                          aria-hidden="true"
                          className="flex h-12 w-16 shrink-0 items-center justify-center rounded-chip bg-canvas text-[11px] text-muted"
                        >
                          사진 없음
                        </div>
                      )}
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[14px] font-medium text-ink">
                          {r.name}
                        </span>
                        <span className="mt-0.5 block truncate text-[12px] text-muted">
                          {r.branchName} · {roomTypeLabel(r.type)} · 최대{" "}
                          {r.capacity}명 · {r.sizeM2}㎡ ·{" "}
                          {r.hourlyPrice.toLocaleString("ko-KR")}원/시간
                        </span>
                      </span>
                      {r.available !== null && (
                        <span
                          className={`shrink-0 rounded-chip border px-2 py-0.5 text-[11px] font-medium ${
                            r.available
                              ? "border-slot-available-border bg-slot-available-bg text-slot-available-ink"
                              : "border-slot-booked-border bg-slot-booked-bg text-slot-booked-ink"
                          }`}
                        >
                          {r.available ? "예약 가능" : "마감"}
                        </span>
                      )}
                    </Link>
                  </li>
                ))
              )}
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}
