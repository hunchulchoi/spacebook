import type { BookingRow } from "@/lib/admin-bookings";

/** One row of the legacy ledger CSV fixture. */
export interface LegacyRow {
  legacyId: string;
  branch: string;
  room: string;
  guest: string;
  start: Date;
  end: Date;
  amount: number;
}

const KST = 9 * 3600_000;
const DT_RE = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})$/;

/** `YYYY-MM-DD HH:mm` interpreted as KST -> Date. null if invalid. */
function parseKst(s: string): Date | null {
  const m = DT_RE.exec(s.trim());
  if (!m) return null;
  const [y, mo, d, h, mi] = m.slice(1).map(Number);
  const ms = Date.UTC(y, mo - 1, d, h, mi) - KST;
  const dt = new Date(ms);
  const k = new Date(ms + KST);
  return k.getUTCFullYear() === y &&
    k.getUTCMonth() === mo - 1 &&
    k.getUTCDate() === d &&
    k.getUTCHours() === h
    ? dt
    : null;
}

/** Minimal RFC 4180 tokenizer: quoted fields, "" escapes, CRLF. */
function csvRecords(text: string): string[][] {
  const rows: string[][] = [];
  let field = "";
  let row: string[] = [];
  let inQ = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQ) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else inQ = false;
      } else field += c;
    } else if (c === '"') inQ = true;
    else if (c === ",") {
      row.push(field);
      field = "";
    } else if (c === "\n") {
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else if (c !== "\r") field += c;
  }
  if (field !== "" || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

const REQUIRED = [
  "legacy_id",
  "branch",
  "room",
  "guest",
  "start",
  "end",
  "amount",
] as const;

/**
 * Parse the legacy ledger CSV. Malformed rows are collected as
 * errors and skipped — the report still renders for the rest.
 */
export function parseLedgerCsv(text: string): {
  rows: LegacyRow[];
  errors: string[];
} {
  const records = csvRecords(text.replace(/^﻿/, ""));
  const errors: string[] = [];
  if (records.length === 0) return { rows: [], errors: ["empty file"] };

  const header = records[0].map((h) => h.trim());
  const idx = new Map(REQUIRED.map((c) => [c, header.indexOf(c)]));
  const missing = REQUIRED.filter((c) => idx.get(c) === -1);
  if (missing.length) {
    return { rows: [], errors: [`missing columns: ${missing.join(", ")}`] };
  }
  const at = (r: string[], c: (typeof REQUIRED)[number]) =>
    (r[idx.get(c)!] ?? "").trim();

  const rows: LegacyRow[] = [];
  for (let i = 1; i < records.length; i++) {
    const r = records[i];
    if (r.length === 1 && r[0].trim() === "") continue; // blank line
    const id = at(r, "legacy_id") || `line-${i + 1}`;
    if (r.length < REQUIRED.length) {
      errors.push(`${id}: expected ${REQUIRED.length} fields, got ${r.length}`);
      continue;
    }
    const start = parseKst(at(r, "start"));
    const end = parseKst(at(r, "end"));
    const amount = Number(at(r, "amount"));
    if (!start) errors.push(`${id}: bad start "${at(r, "start")}"`);
    else if (!end) errors.push(`${id}: bad end "${at(r, "end")}"`);
    else if (end.getTime() <= start.getTime())
      errors.push(`${id}: end must be after start`);
    else if (!/^\d+$/.test(at(r, "amount")) || !Number.isSafeInteger(amount))
      errors.push(`${id}: bad amount "${at(r, "amount")}"`);
    else {
      rows.push({
        legacyId: id,
        branch: at(r, "branch"),
        room: at(r, "room"),
        guest: at(r, "guest"),
        start,
        end,
        amount,
      });
    }
  }
  return { rows, errors };
}

/** Identity used to match a ledger row to a migrated booking. */
export function ledgerKey(r: {
  branch: string;
  room: string;
  start: Date;
  end: Date;
  amount: number;
}): string {
  return [
    r.branch,
    r.room,
    r.start.getTime(),
    r.end.getTime(),
    r.amount,
  ].join("|");
}

const bookingKey = (b: BookingRow) =>
  ledgerKey({
    branch: b.branchName,
    room: b.roomName,
    start: b.startAt,
    end: b.endAt,
    amount: b.totalPrice,
  });

export interface BranchRecon {
  branch: string;
  legacyCount: number;
  newCount: number;
  legacyAmount: number;
  newAmount: number;
  status: "match" | "mismatch";
}

export interface ReconResult {
  legacyCount: number;
  newCount: number;
  matched: number;
  missingInNew: LegacyRow[];
  extraInNew: BookingRow[];
  legacyAmount: number;
  newAmount: number;
  amountDiff: number;
  matchRate: number;
  byBranch: BranchRecon[];
}

/**
 * Multiset reconciliation: each ledger row consumes one matching
 * booking on (branch, room, start, end, amount). Leftovers on either
 * side are reported as missing/extra.
 */
export function reconcile(
  legacy: LegacyRow[],
  current: BookingRow[],
): ReconResult {
  const pool = new Map<string, BookingRow[]>();
  for (const b of current) {
    const k = bookingKey(b);
    const arr = pool.get(k) ?? [];
    arr.push(b);
    pool.set(k, arr);
  }

  const missingInNew: LegacyRow[] = [];
  let matched = 0;
  for (const l of legacy) {
    const arr = pool.get(ledgerKey(l));
    if (arr?.length) {
      arr.pop();
      matched++;
    } else missingInNew.push(l);
  }
  const extraInNew = [...pool.values()].flat();

  const sum = (xs: { amount?: number; totalPrice?: number }[]) =>
    xs.reduce((a, x) => a + (x.amount ?? x.totalPrice ?? 0), 0);
  const legacyAmount = sum(legacy);
  const newAmount = sum(current);

  const branchNames = new Set([
    ...legacy.map((l) => l.branch),
    ...current.map((b) => b.branchName),
  ]);
  const byBranch: BranchRecon[] = [...branchNames].sort().map((branch) => {
    const lRows = legacy.filter((l) => l.branch === branch);
    const nRows = current.filter((b) => b.branchName === branch);
    const la = sum(lRows);
    const na = sum(nRows);
    return {
      branch,
      legacyCount: lRows.length,
      newCount: nRows.length,
      legacyAmount: la,
      newAmount: na,
      status:
        lRows.length === nRows.length && la === na ? "match" : "mismatch",
    };
  });

  return {
    legacyCount: legacy.length,
    newCount: current.length,
    matched,
    missingInNew,
    extraInNew,
    legacyAmount,
    newAmount,
    amountDiff: legacyAmount - newAmount,
    matchRate: legacy.length ? matched / legacy.length : 0,
    byBranch,
  };
}
