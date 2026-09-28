"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import {
  buildSlots,
  selectionFromChips,
  packageInterval,
  isAvailable,
  nextChipPick,
  dragPick,
  expandToMin,
  PACKAGES,
  type Interval,
  type PackageKey,
} from "@/lib/slots";
import { hasFreeRunMs, roomDayWindowMs } from "@/lib/room-search";
import { feeBreakdown, PACKAGE_PRICE } from "@/lib/pricing";
import { pushToast } from "@/lib/toast-store";

type Mode = "hourly" | PackageKey;

const MODE_LABEL: Record<Mode, string> = {
  hourly: "시간제",
  day: "Day 패키지",
  overnight: "Overnight 패키지",
};

const PKG_LABEL: Record<PackageKey, string> = {
  day: "10:00–17:00",
  overnight: "19:00–익일 08:00",
};

const PKG_HOURS: Record<PackageKey, string> = {
  day: "7시간",
  overnight: "13시간",
};

function fmtHM(d: Date): string {
  return new Intl.DateTimeFormat("ko-KR", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "Asia/Seoul",
  }).format(d);
}

function fmtWeekday(d: Date): string {
  return new Intl.DateTimeFormat("ko-KR", {
    weekday: "short",
    timeZone: "Asia/Seoul",
  }).format(d);
}

/** "M/D" for a KST-midnight UTC-ms value */
function kstMonthDay(ms: number): string {
  const k = new Date(ms + 9 * 3600_000);
  return `${k.getUTCMonth() + 1}/${k.getUTCDate()}`;
}

interface UrlState {
  mode: Mode;
  dayIdx: number;
  party: number | null;
  start: string | null;
  end: string | null;
}

function readInitFromUrl(): UrlState {
  const def: UrlState = {
    mode: "hourly",
    dayIdx: 0,
    party: null,
    start: null,
    end: null,
  };
  if (typeof window === "undefined") return def;
  const p = new URLSearchParams(window.location.search);
  const mode = p.get("mode");
  const day = Number(p.get("day"));
  const partyRaw = p.get("party");
  const party = Number(partyRaw);
  return {
    mode:
      mode === "hourly" || mode === "day" || mode === "overnight"
        ? mode
        : def.mode,
    dayIdx: Number.isInteger(day) && day >= 0 ? day : 0,
    // absent param → null (component default applies)
    party:
      partyRaw === null
        ? null
        : Number.isFinite(party) && party >= 1
          ? Math.floor(party)
          : 1,
    start: p.get("start"),
    end: p.get("end"),
  };
}

// URL init must run post-mount — reading window.location during render
// makes the client tree differ from the SSR tree (hydration mismatch).
function useUrlInit(apply: () => void) {
  useEffect(() => {
    apply();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}

export interface BookingStepProps {
  roomId: string;
  roomName: string;
  capacity: number;
  hourlyPrice: number;
  /** per-hour surcharge for guests beyond the base headcount */
  extraPersonFeeHourly?: number;
  openHour: number;
  closeHour: number;
  /** UTC ms of consecutive KST-midnights, starting today */
  dayStartsUtcMs: number[];
  /** bookings overlapping the day range (already filtered to this room) */
  bookings: { start: string; end: string; status: string }[];
  /** cleaning buffer after each booking — chips in the tail are taken */
  bufferMinutes?: number;
  /** injectable for tests; default Date.now() */
  nowMs?: number;
  /** availability auto-refresh interval; 0 disables (tests) */
  refreshMs?: number;
}

export function BookingStep({
  roomId,
  roomName,
  capacity,
  hourlyPrice,
  extraPersonFeeHourly,
  openHour,
  closeHour,
  dayStartsUtcMs,
  bookings,
  bufferMinutes = 0,
  nowMs,
  refreshMs = 30_000,
}: BookingStepProps) {
  const [mode, setMode] = useState<Mode>("hourly");
  const [dayIdx, setDayIdx] = useState(0);
  const [picked, setPicked] = useState<number[]>([]);
  /** live availability — starts from SSR props, patched by refresh */
  const [liveBookings, setLiveBookings] = useState(bookings);
  const [serverNowMs, setServerNowMs] = useState<number | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  /** inline guide after an auto-expansion or a failed one */
  const [note, setNote] = useState<string | null>(null);
  /** selection exists but can't reach the 2h minimum */
  const [tooShort, setTooShort] = useState(false);
  const dragRef = useRef<{
    /** day column the gesture started in — drags never cross days */
    day: number;
    anchor: number;
    hover: number;
    moved: boolean;
    /** selection before the gesture — restored on pointercancel */
    prev: number[];
  } | null>(null);
  /** suppress the synthetic click that follows a drag release on a chip */
  const suppressClick = useRef<{ day: number; idx: number; at: number } | null>(
    null,
  );
  /** "push" marks a committed change (one history entry per user action);
   *  "replace" covers in-progress drags and party tweaks. */
  const navIntent = useRef<"push" | "replace">("replace");
  /** bumped on every commit so the URL effect runs even when the
   *  resulting selection equals the last in-place update (drag end) */
  const [commitSeq, setCommitSeq] = useState(0);
  /** true once the first applyUrlState has run — until then the URL-sync
   *  effect must not write, or a shared ?start&end link gets wiped by
   *  pre-hydration state (and lost entirely under StrictMode replay) */
  const [hydrated, setHydrated] = useState(false);
  /** timetable cell tooltip — stores only the cell identity, the slot is
   *  looked up live so a refresh can't show stale data */
  const [cellTip, setCellTip] = useState<{
    day: number;
    row: number;
    x: number;
    y: number;
    place: "above" | "below";
  } | null>(null);
  const cellTipRef = useRef<typeof cellTip>(null);
  cellTipRef.current = cellTip;
  /** live horizon — replaced when the server clock rolls over */
  const [days, setDays] = useState<number[]>(dayStartsUtcMs);
  /** suppresses overlapping refreshes (focus + visibilitychange co-fire) */
  const inFlight = useRef(false);
  // spec default: 기준 4인 counter (clamped to capacity)
  const [party, setParty] = useState(() => Math.min(4, capacity));
  const now = nowMs ?? serverNowMs ?? Date.now();

  const effDayIdx = dayIdx >= 0 && dayIdx < days.length ? dayIdx : 0;
  const dayStart = days[effDayIdx];
  // live bookings hold the room for bufferMinutes after checkout, and
  // symmetrically require bufferMinutes of clearance BEFORE them —
  // a chip inside [start-buf, start) can never be part of a valid
  // selection (its end+buf would hit the next booking). Blocks occupy
  // only their own range.
  const bookedIntervals = useMemo<Interval[]>(
    () =>
      liveBookings.map((b) => {
        const pad = (b.status === "blocked" ? 0 : bufferMinutes) * 60_000;
        return {
          start: new Date(new Date(b.start).getTime() - pad),
          end: new Date(new Date(b.end).getTime() + pad),
        };
      }),
    [liveBookings, bufferMinutes],
  );

  /** ms form for the per-day availability dots in the date strip */
  const bookingsMs = useMemo(
    () =>
      liveBookings.map((b) => ({
        start: Date.parse(b.start),
        end: Date.parse(b.end),
        status: b.status,
      })),
    [liveBookings],
  );

  /** slot rows for every horizon day — the timetable renders them all */
  const daySlots = useMemo(
    () =>
      days.map((d, i) =>
        buildSlots({
          openHour,
          closeHour,
          dayStartUtcMs: d,
          bookings: bookedIntervals,
          nowMs: i === 0 ? now : undefined,
        }),
      ),
    [days, openHour, closeHour, bookedIntervals, now],
  );
  const slots = useMemo(
    () => daySlots[effDayIdx] ?? [],
    [daySlots, effDayIdx],
  );

  const packageStatus = useMemo(() => {
    const out = {} as Record<
      PackageKey,
      { blocked: boolean; reason: string | null }
    >;
    for (const key of Object.keys(PACKAGES) as PackageKey[]) {
      const iv = packageInterval(key, dayStart);
      const past = iv.start.getTime() < now;
      const taken = !isAvailable(iv, bookedIntervals);
      out[key] = {
        blocked: past || taken,
        reason: past
          ? `시작 시간(${fmtHM(iv.start)})이 지났습니다`
          : taken
            ? "해당 시간대에 다른 예약이 있습니다"
            : null,
      };
    }
    return out;
  }, [dayStart, bookedIntervals, now]);

  const packageBlocked = useMemo(() => {
    const out = {} as Record<PackageKey, boolean>;
    for (const key of Object.keys(packageStatus) as PackageKey[]) {
      out[key] = packageStatus[key].blocked;
    }
    return out;
  }, [packageStatus]);

  const selection: Interval | null = useMemo(() => {
    if (mode === "hourly") {
      return selectionFromChips(picked.map((i) => slots[i]).filter(Boolean));
    }
    if (packageBlocked[mode]) return null;
    return packageInterval(mode, dayStart);
  }, [mode, picked, slots, packageBlocked, dayStart]);

  const hours = selection
    ? (selection.end.getTime() - selection.start.getTime()) / 3600_000
    : 0;
  const fees = feeBreakdown({
    hours,
    hourlyPrice,
    partySize: party,
    mode,
    capacity,
    extraFeePerHour: extraPersonFeeHourly,
  });

  const selStartIso = selection?.start.toISOString() ?? "";
  const selEndIso = selection?.end.toISOString() ?? "";

  /**
   * Restore mode/day/party/selection from the current URL. Runs on mount
   * (shared links) and on popstate (back/forward). A start/end that no
   * longer maps to free contiguous chips is dropped with inline recovery
   * guidance rather than a reload or a broken selection.
   */
  function applyUrlState() {
    const v = readInitFromUrl();
    setHydrated(true);
    const urlDayIdx = v.dayIdx < days.length ? v.dayIdx : 0;
    setMode(v.mode);
    setDayIdx(urlDayIdx);
    setParty(
      v.party !== null ? Math.min(v.party, capacity) : Math.min(4, capacity),
    );
    setTooShort(false);
    setNote(null);
    if (v.mode !== "hourly" || !v.start || !v.end) {
      setPicked([]);
      return;
    }
    const startMs = Date.parse(v.start);
    const endMs = Date.parse(v.end);
    const dayStartMs = days[urlDayIdx] ?? days[0];
    const target = buildSlots({
      openHour,
      closeHour,
      dayStartUtcMs: dayStartMs,
      bookings: bookedIntervals,
      nowMs: urlDayIdx === 0 ? now : undefined,
    });
    const idx = target
      .map((s, i) =>
        s.start.getTime() >= startMs && s.end.getTime() <= endMs ? i : -1,
      )
      .filter((i) => i >= 0);
    const valid =
      Number.isFinite(startMs) &&
      Number.isFinite(endMs) &&
      endMs > startMs &&
      idx.length > 0 &&
      target[idx[0]].start.getTime() === startMs &&
      target[idx[idx.length - 1]].end.getTime() === endMs &&
      idx.every((x, k) => k === 0 || x === idx[k - 1] + 1) &&
      idx.every((i) => !target[i].taken);
    if (!valid) {
      setPicked([]);
      setNote("이전 선택을 복원할 수 없습니다 — 시간을 다시 선택해 주세요");
    } else {
      // reuse the commit path: enforces the 2h minimum on restored and
      // shared/doctored URLs, with the same inline guidance
      commitPick(idx, target);
      // popstate/mount must canonicalize the current entry, not push
      navIntent.current = "replace";
    }
  }

  const applyRef = useRef(applyUrlState);
  applyRef.current = applyUrlState;

  useUrlInit(() => applyRef.current());

  // back/forward → re-read the entry's URL and restore client state
  useEffect(() => {
    const onPop = () => applyRef.current();
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  /**
   * URL mirrors committed state for share/back navigation — History API
   * only, never a document reload. Committed picks push one entry each;
   * in-progress drags and counter tweaks replace the current entry.
   */
  useEffect(() => {
    // wait for the URL init before writing — otherwise the first render's
    // empty state would canonicalize away a shared link's start/end
    if (!hydrated) return;
    // an in-flight drag must not touch the URL — otherwise the committed
    // history entry gets overwritten by every intermediate frame and the
    // final pointerup (state unchanged) never pushes a new one
    if (dragRef.current) return;
    const p = new URLSearchParams(
      typeof window !== "undefined" ? window.location.search : "",
    );
    p.set("room", roomId);
    p.set("mode", mode);
    p.set("day", String(effDayIdx));
    p.set("party", String(party));
    if (selStartIso) {
      p.set("start", selStartIso);
      p.set("end", selEndIso);
    }
    const url = `?${p.toString()}`;
    const intent = navIntent.current;
    navIntent.current = "replace";
    if (window.location.search === url) return;
    if (intent === "push") {
      window.history.pushState({ sb: 1 }, "", url);
    } else {
      window.history.replaceState({ sb: 1 }, "", url);
    }
  }, [hydrated, mode, effDayIdx, party, selStartIso, selEndIso, roomId, commitSeq]);

  /**
   * Availability refresh — patches chip state in place. Manual button,
   * window focus, and a light interval while visible; failures surface
   * as an in-app toast, never a dialog or reload.
   */
  const refreshRef = useRef<(manual?: boolean) => Promise<void>>(async () => {});
  refreshRef.current = async (manual = false) => {
    // focus and visibilitychange co-fire on tab return — one request only
    if (inFlight.current) return;
    inFlight.current = true;
    setRefreshing(true);
    try {
      const res = await fetch(
        `/api/rooms/${encodeURIComponent(roomId)}/availability`,
        { headers: { accept: "application/json" }, cache: "no-store" },
      );
      if (!res.ok) throw new Error(`availability ${res.status}`);
      const data = (await res.json()) as {
        serverNow?: string;
        dayStarts?: number[];
        bookings?: { start: string; end: string; status: string }[];
      };
      if (Array.isArray(data.bookings)) setLiveBookings(data.bookings);
      const t = data.serverNow ? Date.parse(data.serverNow) : NaN;
      if (Number.isFinite(t)) setServerNowMs(t);
      // midnight rollover: the server window moved — any selection is
      // date-bound (chips by index, packages by dayStart), so reset the
      // whole picker to a neutral state instead of silently retargeting
      if (
        Array.isArray(data.dayStarts) &&
        (data.dayStarts[0] !== days[0] ||
          data.dayStarts.length !== days.length)
      ) {
        setDays(data.dayStarts);
        setMode("hourly");
        setDayIdx(0);
        setPicked([]);
        setTooShort(false);
        setNote("자정이 지나 날짜가 갱신되었습니다 — 시간을 다시 선택해 주세요");
      }
    } catch {
      // background polls fail silently; only the manual button toasts
      if (manual) {
        pushToast({
          kind: "error",
          message: "예약 현황을 불러오지 못했습니다 — 잠시 후 다시 시도해 주세요",
        });
      }
    } finally {
      inFlight.current = false;
      setRefreshing(false);
    }
  };

  useEffect(() => {
    if (refreshMs <= 0) return;
    const tick = () => {
      if (!document.hidden) void refreshRef.current(false);
    };
    const onFocus = () => void refreshRef.current(false);
    const t = setInterval(tick, refreshMs);
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(t);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [refreshMs]);

  /**
   * Commit a raw chip pick: enforce the 2h minimum by expanding to the
   * next valid boundary, and always explain the change inline.
   */
  function commitPick(next: number[], slotList = slots) {
    navIntent.current = "push";
    setCommitSeq((s) => s + 1);
    if (next.length === 0) {
      setPicked([]);
      setTooShort(false);
      setNote(null);
      return;
    }
    const r = expandToMin(next, slotList);
    setPicked(r.picked);
    setTooShort(!r.ok);
    if (!r.ok) {
      setNote(
        "최소 2시간이 필요합니다 — 인접 시간이 예약되어 확장할 수 없습니다",
      );
    } else if (r.adjusted) {
      const start = slotList[r.picked[0]]?.start;
      const end = slotList[r.picked[r.picked.length - 1]]?.end;
      setNote(
        `최소 2시간 이용 — ${start ? fmtHM(start) : ""}–${end ? fmtHM(end) : ""}로 자동 조정했습니다`,
      );
    } else {
      setNote(null);
    }
  }

  function tapChip(i: number) {
    commitPick(nextChipPick(picked, i, slots));
  }

  /** cell click: same-day behaves like a chip tap; another day's cell
   *  switches the date and selects the slot in one action */
  function onCellClick(day: number, i: number) {
    const s = suppressClick.current;
    if (s && s.day === day && s.idx === i && Date.now() - s.at < 500) {
      suppressClick.current = null;
      return;
    }
    suppressClick.current = null;
    if (day !== effDayIdx) {
      const target = daySlots[day] ?? [];
      setDayIdx(day);
      commitPick(nextChipPick([], i, target), target);
      return;
    }
    tapChip(i);
  }

  /** hover/focus tooltip on a timetable cell — td so disabled chips
   *  (which don't reliably fire pointer events) are covered too */
  function showCellTip(day: number, row: number, el: HTMLElement) {
    if (dragRef.current) return;
    const r = el.getBoundingClientRect();
    const vw = window.innerWidth || 0;
    // tooltip is max-w-[240px] centered on the cell — clamp its centre so
    // the box never leaves the viewport (+4px margin)
    const half = 124;
    const x = Math.min(
      Math.max(r.left + r.width / 2, half),
      Math.max(half, vw - half),
    );
    const place = r.top < 140 ? "below" : "above";
    setCellTip({ day, row, x, y: place === "above" ? r.top : r.bottom, place });
  }

  function hideCellTip() {
    if (dragRef.current) return;
    setCellTip(null);
  }

  // clear the tip on any scroll/resize — fixed coords go stale
  useEffect(() => {
    const clear = () => setCellTip(null);
    // an open tip swallows Escape in capture phase — otherwise the same
    // keypress would reach the offcanvas window listener and close the
    // drawer the user didn't intend to dismiss
    const esc = (e: KeyboardEvent) => {
      if (e.key === "Escape" && cellTipRef.current) {
        e.stopPropagation();
        setCellTip(null);
      }
    };
    window.addEventListener("scroll", clear, { capture: true });
    window.addEventListener("resize", clear);
    window.addEventListener("keydown", esc, { capture: true });
    return () => {
      window.removeEventListener("scroll", clear, { capture: true });
      window.removeEventListener("resize", clear);
      window.removeEventListener("keydown", esc, { capture: true });
    };
  }, []);

  /** drag: pointerdown anchors, pointermove extends, pointerup commits */
  function onChipPointerDown(e: React.PointerEvent) {
    setCellTip(null);
    const el = (e.target as HTMLElement).closest<HTMLElement>("[data-chip-idx]");
    if (!el) return;
    const day = Number(el.dataset.dayIdx ?? effDayIdx);
    const anchor = Number(el.dataset.chipIdx);
    if (day !== effDayIdx) {
      setDayIdx(day);
      navIntent.current = "push";
      setCommitSeq((s) => s + 1);
    }
    dragRef.current = {
      day,
      anchor,
      hover: anchor,
      moved: false,
      prev: day === effDayIdx ? picked : [],
    };
    setNote(null);
  }

  // pointermove/up can land outside the row — track on window. A
  // cancelled gesture (touch scroll takeover) restores the pre-drag
  // selection instead of committing an accidental range.
  useEffect(() => {
    const move = (e: PointerEvent) => {
      const d = dragRef.current;
      if (!d) return;
      const el = document
        .elementFromPoint(e.clientX, e.clientY)
        ?.closest<HTMLElement>("[data-chip-idx]");
      if (!el) return;
      // a drag stays in its own day column — bookings can't span days
      if (Number(el.dataset.dayIdx ?? effDayIdx) !== d.day) return;
      const idx = Number(el.dataset.chipIdx);
      if (!d.moved && idx === d.anchor) return;
      d.moved = true;
      d.hover = idx;
      setPicked(dragPick(d.anchor, idx, daySlots[d.day] ?? []));
    };
    const up = () => {
      const d = dragRef.current;
      dragRef.current = null;
      if (d?.moved) {
        // the click that follows a release on a chip must not re-pick it
        suppressClick.current = { day: d.day, idx: d.hover, at: Date.now() };
        commitPick(
          dragPick(d.anchor, d.hover, daySlots[d.day] ?? []),
          daySlots[d.day] ?? [],
        );
      }
    };
    const cancel = () => {
      const d = dragRef.current;
      dragRef.current = null;
      if (d?.moved) {
        setPicked(d.prev);
        setTooShort(false);
      }
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", cancel);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", cancel);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [daySlots]);

  /** grid keyboard nav: ↑↓ move between free slots in the column,
   *  ←→ jump to the same time on the adjacent day */
  function onCellKeyDown(e: React.KeyboardEvent, day: number, i: number) {
    if (e.key === "Escape") {
      // a visible tip swallows Escape — it must not bubble to the
      // offcanvas window listener that closes the whole drawer
      if (cellTip) e.stopPropagation();
      setCellTip(null);
      return;
    }
    const list = daySlots[day] ?? [];
    const focusCell = (d2: number, j2: number) =>
      document
        .querySelector<HTMLElement>(
          `[data-day-idx="${d2}"][data-chip-idx="${j2}"]`,
        )
        ?.focus();
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const dir = e.key === "ArrowDown" ? 1 : -1;
      let j = i + dir;
      while (j >= 0 && j < list.length && list[j].taken) j += dir;
      if (j >= 0 && j < list.length) focusCell(day, j);
    } else if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
      e.preventDefault();
      const d2 = day + (e.key === "ArrowRight" ? 1 : -1);
      if (d2 >= 0 && d2 < days.length) focusCell(d2, i);
    }
  }

  /** date-strip button — shared by the grid header and the package picker */
  function renderDayButton(d: number, i: number) {
    const win = roomDayWindowMs(d, openHour, closeHour);
    const free = hasFreeRunMs(
      {
        // today: only the remaining hours count toward availability
        from: i === 0 ? Math.max(win.from, now) : win.from,
        to: win.to,
      },
      bookingsMs,
      bufferMinutes,
    );
    const top = i === 0 ? "오늘" : i === 1 ? "내일" : fmtWeekday(new Date(d));
    const md = kstMonthDay(d);
    return (
      <button
        key={d}
        type="button"
        aria-pressed={effDayIdx === i}
        aria-label={`${top} · ${md}`}
        data-day-idx={i}
        data-available={free}
        onClick={() => {
          navIntent.current = "push";
          setCommitSeq((s) => s + 1);
          setDayIdx(i);
          setPicked([]);
          setNote(null);
          setTooShort(false);
        }}
        className={`flex min-h-[44px] w-full min-w-[52px] shrink-0 flex-col items-center justify-center rounded-chip border px-2 py-1.5 transition-colors focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2 ${
          effDayIdx === i
            ? "border-accent bg-accent-soft text-accent"
            : "border-border bg-surface text-muted"
        }`}
      >
        <span className="text-[11px] font-medium leading-tight">{top}</span>
        <span className="text-[13px] font-medium tabular-nums leading-tight">
          {md}
        </span>
        <span
          aria-hidden="true"
          className={`mt-1 h-1 w-1 rounded-full ${
            free ? "bg-slot-available-ink" : "bg-border"
          }`}
        />
      </button>
    );
  }

  const pickedSet = new Set(picked);
  // live lookup — a refresh can flip a cell between hover and render
  const tipSlot = cellTip
    ? (daySlots[cellTip.day]?.[cellTip.row] ?? null)
    : null;
  const tipDayMs = cellTip ? days[cellTip.day] : null;
  const tipTop =
    tipDayMs != null
      ? cellTip!.day === 0
        ? "오늘"
        : cellTip!.day === 1
          ? "내일"
          : fmtWeekday(new Date(tipDayMs))
      : "";
  const tipStatus = tipSlot
    ? tipSlot.past
      ? "지난 시간"
      : tipSlot.taken
        ? "예약됨"
        : cellTip!.day === effDayIdx && pickedSet.has(cellTip!.row)
          ? "선택됨"
          : "예약 가능"
    : "";
  /** a refresh may have given the room to someone else mid-selection —
   *  either the interval now overlaps, or (hourly) a picked chip flipped
   *  to taken so the selection can no longer be built at all */
  const selectionConflict =
    (mode === "hourly" && picked.length > 0 && selection === null) ||
    (selection !== null && !isAvailable(selection, bookedIntervals));
  const canNext = selection !== null && !tooShort && !selectionConflict;
  // chips that were picked but flipped to taken by a refresh — keep the
  // dead range visible instead of collapsing to "시간을 선택하세요"
  const deadRange =
    mode === "hourly" && selection === null && picked.length > 0
      ? {
          start: slots[picked[0]]?.start,
          end: slots[picked[picked.length - 1]]?.end,
        }
      : null;

  return (
    <div className="space-y-6 pb-36">
      <div>
        <h1 className="text-[22px] font-semibold text-ink">{roomName}</h1>
        <p className="mt-1 text-[13px] text-muted">
          최대 {capacity}명 · {hourlyPrice.toLocaleString("ko-KR")}원/시간
        </p>
      </div>

      {/* mode toggle: hourly / packages */}
      <div className="space-y-2">
        <div role="group" aria-label="예약 방식" className="flex gap-2">
          {(Object.keys(MODE_LABEL) as Mode[]).map((m) => {
            const blocked = m !== "hourly" && packageBlocked[m];
            return (
              <button
                key={m}
                type="button"
                aria-pressed={mode === m}
                disabled={blocked}
                onClick={() => {
                  navIntent.current = "push";
                  setCommitSeq((s) => s + 1);
                  setMode(m);
                  setPicked([]);
                  setNote(null);
                  setTooShort(false);
                }}
                className={`min-h-[44px] flex-1 break-keep rounded-chip border px-3 py-2 text-[13px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2 ${
                  blocked
                    ? "cursor-not-allowed border-border bg-slot-blocked-bg text-slot-blocked-ink"
                    : mode === m
                      ? "border-accent bg-accent-soft text-accent"
                      : "border-border bg-surface text-muted"
                }`}
              >
                {MODE_LABEL[m]}
              </button>
            );
          })}
        </div>
        {/* why a package mode is disabled — picked for the selected day */}
        {(Object.keys(PKG_LABEL) as PackageKey[]).some(
          (k) => packageBlocked[k],
        ) && (
          <ul className="space-y-1" aria-label="패키지 선택 불가 안내">
            {(Object.keys(PKG_LABEL) as PackageKey[])
              .filter((k) => packageBlocked[k])
              .map((k) => (
                <li key={k} className="break-keep text-[12px] text-muted">
                  <span className="font-medium text-ink">{MODE_LABEL[k]}</span>
                  {" — "}
                  {packageStatus[k].reason} 다른 날짜를 선택해 보세요.
                </li>
              ))}
          </ul>
        )}
      </div>

      {/* package modes pick a day from the strip — hourly uses the
          timetable header below */}
      {mode !== "hourly" && (
        <div
          role="group"
          aria-label="날짜 선택"
          className="flex gap-1.5 overflow-x-auto pb-1"
        >
          {days.map((d, i) => renderDayButton(d, i))}
        </div>
      )}

      {/* in-place availability refresh — never a reload */}
      <div className="flex items-center justify-end gap-2 text-[12px] text-muted">
        <span aria-live="polite">{refreshing ? "예약 현황 확인 중…" : ""}</span>
        <button
          type="button"
          aria-busy={refreshing}
          disabled={refreshing}
          onClick={() => void refreshRef.current(true)}
          className="flex min-h-[44px] items-center gap-1 rounded-chip border border-border bg-surface px-3 py-2 text-[12px] font-medium text-muted transition-colors hover:text-ink focus-visible:outline-2 focus-visible:outline-accent focus-visible:outline-offset-2"
        >
          <span aria-hidden="true">↻</span> 새로고침
        </button>
      </div>

      {/* hourly timetable — every horizon day as a column so open slots
          are visible at a glance */}
      {mode === "hourly" ? (
        <section aria-label="시간 선택">
          <p className="mb-2 text-[13px] font-medium text-ink">
            시간 선택{" "}
            <span className="text-muted">
              (30분 단위 · 드래그/연속 선택 · 최소 2시간)
            </span>
          </p>
          {bufferMinutes > 0 && (
            <p className="mb-2 text-[12px] text-muted">
              각 예약 후 {bufferMinutes}분 청소 버퍼가 적용됩니다
            </p>
          )}
          {effDayIdx === 0 && slots.length > 0 && slots.every((s) => s.past) && (
            <p className="mb-2 rounded-card border border-border bg-surface p-4 text-center text-[13px] text-muted">
              오늘은 예약 가능한 시간이 없습니다
            </p>
          )}
          <div
            className="max-h-[65vh] overflow-auto rounded-card border border-border bg-surface select-none"
            onPointerDown={onChipPointerDown}
            onPointerLeave={hideCellTip}
            onPointerCancel={hideCellTip}
            onScroll={hideCellTip}
          >
            <table
              role="grid"
              aria-label="날짜·시간 선택"
              className="w-full min-w-[640px] border-collapse"
            >
              <thead>
                <tr>
                  <th className="sticky left-0 top-0 z-30 w-12 bg-surface p-1 text-left text-[11px] font-medium text-muted">
                    시간
                  </th>
                  {days.map((d, i) => (
                    <th
                      key={d}
                      scope="col"
                      className="sticky top-0 z-20 bg-surface p-1 align-top"
                    >
                      {renderDayButton(d, i)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {(daySlots[0] ?? []).map((s0, row) => (
                  <tr key={s0.start.getTime()}>
                    <th
                      scope="row"
                      className="sticky left-0 z-10 bg-surface px-1 text-right text-[10px] font-normal tabular-nums text-muted"
                    >
                      {fmtHM(s0.start)}
                    </th>
                    {days.map((d, i) => {
                      const s = daySlots[i]?.[row];
                      const active = i === effDayIdx;
                      const label = `${
                        i === 0 ? "오늘" : i === 1 ? "내일" : fmtWeekday(new Date(d))
                      } · ${kstMonthDay(d)} ${s ? fmtHM(s.start) : ""}`;
                      // taken/past cells carry no focusable button — the
                      // status lives on the td label for screen readers and
                      // in the hover tooltip (no tabIndex: a focusable cell
                      // per blocked slot would blow up the drawer's focus trap)
                      const inactiveCell = s && (s.past || s.taken);
                      return (
                        <td
                          key={d}
                          className="p-0.5"
                          aria-label={
                            inactiveCell
                              ? `${label}${s.past ? " · 지난 시간" : " · 예약됨"}`
                              : undefined
                          }
                          onPointerEnter={(e) => {
                            if (s) showCellTip(i, row, e.currentTarget);
                          }}
                          onPointerLeave={hideCellTip}
                        >
                          {s && !s.past ? (
                            <button
                              type="button"
                              data-day-idx={i}
                              data-chip-idx={row}
                              disabled={s.taken}
                              aria-describedby={
                                cellTip?.day === i && cellTip?.row === row
                                  ? "book-cell-tip"
                                  : undefined
                              }
                              onFocus={(e) =>
                                showCellTip(i, row, e.currentTarget)
                              }
                              onBlur={hideCellTip}
                              aria-pressed={active ? pickedSet.has(row) : undefined}
                              aria-label={
                                active
                                  ? undefined
                                  : `${label}${s.taken ? " · 예약됨" : " · 예약 가능"}`
                              }
                              onClick={() => onCellClick(i, row)}
                              onKeyDown={(e) => onCellKeyDown(e, i, row)}
                              className={`block h-7 w-full min-w-[44px] rounded border text-[10px] tabular-nums transition-colors focus-visible:outline-2 focus-visible:outline-accent ${
                                s.taken
                                  ? `cursor-not-allowed border-slot-booked-border bg-slot-booked-bg ${active ? "text-slot-booked-ink line-through" : ""}`
                                  : active && pickedSet.has(row)
                                    ? "border-accent bg-accent-soft text-accent-ink outline-1 outline-accent"
                                    : "border-slot-available-border bg-slot-available-bg text-slot-available-ink hover:bg-accent-soft"
                              }`}
                            >
                              {active ? fmtHM(s.start) : ""}
                            </button>
                          ) : (
                            <span
                              aria-hidden="true"
                              className="block h-7 w-full"
                            />
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {note && (
            <p
              role="status"
              className={`mt-2 text-[12px] ${
                tooShort ? "text-slot-conflict-ink" : "text-muted"
              }`}
            >
              {note}
            </p>
          )}
          {/* portal escapes the offcanvas slide-in transform — a retained
              `transform` would make the fixed tooltip position relative
              to the panel, not the viewport */}
          {cellTip &&
            tipSlot &&
            typeof document !== "undefined" &&
            createPortal(
            <div
              role="tooltip"
              id="book-cell-tip"
              className="pointer-events-none fixed z-50 w-max max-w-[240px] rounded-chip border border-border bg-surface px-3 py-2 text-left shadow-modal"
              style={
                cellTip.place === "above"
                  ? {
                      left: cellTip.x,
                      top: cellTip.y - 6,
                      transform: "translate(-50%, -100%)",
                    }
                  : {
                      left: cellTip.x,
                      top: cellTip.y + 6,
                      transform: "translate(-50%, 0)",
                    }
              }
            >
              <p className="text-[12px] font-medium text-ink">
                {tipTop} · {tipDayMs != null && kstMonthDay(tipDayMs)} ·{" "}
                {fmtHM(tipSlot.start)}–{fmtHM(tipSlot.end)}
              </p>
              <p
                className={`mt-0.5 text-[11px] ${
                  tipStatus === "예약 가능" || tipStatus === "선택됨"
                    ? "text-accent"
                    : "text-muted"
                }`}
              >
                {tipStatus === "예약됨"
                  ? "예약됨 — 다른 시간을 선택해 주세요"
                  : tipStatus === "지난 시간"
                    ? "지난 시간 — 선택할 수 없습니다"
                    : tipStatus}
              </p>
            </div>,
              document.body,
            )}
        </section>
      ) : (
        <section
          aria-label="패키지 시간"
          className={`rounded-card border p-4 ${
            packageBlocked[mode]
              ? "border-slot-conflict-border bg-slot-conflict-bg"
              : "border-slot-package-border bg-slot-package-bg"
          }`}
        >
          <p
            className={`text-[14px] font-medium ${
              packageBlocked[mode]
                ? "text-slot-conflict-ink"
                : "text-slot-package-ink"
            }`}
          >
            {MODE_LABEL[mode]} · {PKG_LABEL[mode]} ·{" "}
            {PACKAGE_PRICE[mode as PackageKey].toLocaleString("ko-KR")}원
          </p>
          <p className="mt-1 text-[12px] text-muted">
            {packageBlocked[mode]
              ? `${packageStatus[mode as PackageKey]?.reason ?? "선택할 수 없습니다"} 다른 날짜를 선택해 보세요.`
              : `${PACKAGES[mode].daySpan === 0 ? "당일" : "익일"} 고정 시간 패키지 · ${PKG_HOURS[mode as PackageKey]}`}
          </p>
        </section>
      )}

      {selectionConflict && (
        <p role="status" className="text-[12px] text-slot-conflict-ink">
          선택한 시간에 방금 다른 예약이 생겼습니다 — 시간을 다시 확인해 주세요
        </p>
      )}

      {/* party size stepper */}
      <section
        aria-label="인원 선택"
        className="rounded-card border border-border bg-surface p-4"
      >
        <div className="flex items-center justify-between">
          <span className="text-[14px] font-medium text-ink">인원</span>
          <div className="flex items-center gap-3">
            <button
              type="button"
              aria-label="인원 감소"
              disabled={party <= 1}
              onClick={() => {
                navIntent.current = "replace";
                setParty((p) => Math.max(1, p - 1));
              }}
              className="h-11 w-11 rounded-chip border border-border text-[18px] text-ink disabled:opacity-40"
            >
              −
            </button>
            <span
              aria-live="polite"
              className="w-12 text-center text-[16px] font-semibold text-ink"
            >
              {party}명
            </span>
            <button
              type="button"
              aria-label="인원 증가"
              disabled={party >= capacity}
              onClick={() => {
                navIntent.current = "replace";
                setParty((p) => Math.min(capacity, p + 1));
              }}
              className="h-11 w-11 rounded-chip border border-border text-[18px] text-ink disabled:opacity-40"
            >
              +
            </button>
          </div>
        </div>
        <p className="mt-2 text-[12px] text-muted" aria-live="polite">
          {party >= capacity
            ? `최대 수용 인원입니다 (${capacity}명)`
            : `1~${capacity}명 · 인당 요금은 아래 요약에서 확인`}
        </p>
      </section>

      {/* sticky summary bar — above mobile tab bar */}
      <div
        aria-live="polite"
        className="fixed inset-x-0 bottom-[calc(48px+env(safe-area-inset-bottom))] z-10 px-4 sm:bottom-4"
      >
        <div className="mx-auto flex max-w-[640px] items-center justify-between gap-3 rounded-card border border-border bg-surface p-4 shadow-modal">
          <div className="min-w-0">
            <p className="truncate text-[13px] font-medium text-ink">
              {selection
                ? `${fmtHM(selection.start)}–${fmtHM(selection.end)} · ${party}명`
                : deadRange?.start && deadRange?.end
                  ? `${fmtHM(deadRange.start)}–${fmtHM(deadRange.end)} · 마감됨`
                  : "시간을 선택하세요"}
            </p>
            {selection && (
              <>
                <p className="text-[15px] font-semibold text-accent">
                  {fees.total.toLocaleString("ko-KR")}원
                  <span className="ml-1.5 text-[12px] font-medium text-muted">
                    1인 {fees.perPerson.toLocaleString("ko-KR")}원
                  </span>
                </p>
                <p className="text-[11px] text-muted">
                  대여료 {fees.rentalFee.toLocaleString("ko-KR")}
                  {fees.extraPersonFee > 0 &&
                    ` + 인원 ${fees.extraPersonFee.toLocaleString("ko-KR")}`}{" "}
                  + 보증금 {fees.deposit.toLocaleString("ko-KR")}
                </p>
              </>
            )}
          </div>
          <Link
            href={
              selection
                ? `/book/${roomId}/checkout?start=${encodeURIComponent(
                    selection.start.toISOString(),
                  )}&end=${encodeURIComponent(
                    selection.end.toISOString(),
                  )}&party=${party}&mode=${mode}`
                : "#"
            }
            aria-disabled={!canNext}
            tabIndex={canNext ? 0 : -1}
            onClick={(e) => {
              if (!canNext) e.preventDefault();
            }}
            className={`flex h-12 shrink-0 items-center rounded-control px-6 text-[15px] font-medium transition-colors ${
              canNext
                ? "bg-accent text-surface hover:bg-accent-hover"
                : "pointer-events-none bg-accent opacity-40"
            }`}
          >
            다음
          </Link>
        </div>
      </div>
    </div>
  );
}
