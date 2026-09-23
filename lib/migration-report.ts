import path from "node:path";
import type { BookingRow } from "@/lib/admin-bookings";
import { formatBranchKoreanName } from "@/lib/branches";

/**
 * Where the reconciliation ledger CSV is read from. Operators can mount a
 * real export and point `LEGACY_LEDGER_PATH` at it; otherwise the bundled
 * PoC fixture under `fixtures/` is used.
 */
export function ledgerFilePath(): string {
  const override = process.env.LEGACY_LEDGER_PATH?.trim();
  return (
    override || path.join(process.cwd(), "fixtures", "legacy-ledger.csv")
  );
}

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
    k.getUTCHours() === h &&
    k.getUTCMinutes() === mi
    ? dt
    : null;
}

/** Minimal RFC 4180 tokenizer: quoted fields, "" escapes, CRLF.
 *  Returns rows plus a flag for an unterminated final quote. */
function csvRecords(text: string): { records: string[][]; unclosed: boolean } {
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
  return { records: rows, unclosed: inQ };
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
  const { records, unclosed } = csvRecords(text.replace(/^﻿/, ""));
  const errors: string[] = [];
  if (unclosed) errors.push("unterminated quoted field");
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
    if (r.length !== header.length) {
      errors.push(`${id}: expected ${header.length} fields, got ${r.length}`);
      continue;
    }
    const start = parseKst(at(r, "start"));
    const end = parseKst(at(r, "end"));
    const amountRaw = at(r, "amount").replace(/,/g, "");
    const amount = Number(amountRaw);
    if (!start) errors.push(`${id}: bad start "${at(r, "start")}"`);
    else if (!end) errors.push(`${id}: bad end "${at(r, "end")}"`);
    else if (end.getTime() <= start.getTime())
      errors.push(`${id}: end must be after start`);
    else if (!/^\d+$/.test(amountRaw) || !Number.isSafeInteger(amount))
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
  if (rows.length === 0 && errors.length === 0) {
    errors.push("no data rows");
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
    formatBranchKoreanName(r.branch),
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
  /** legacy rows matched / legacy rows */
  matchRate: number;
  /** true only when both sides agree 1:1 — extras still flag dirty */
  clean: boolean;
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
    ...legacy.map((l) => formatBranchKoreanName(l.branch)),
    ...current.map((b) => formatBranchKoreanName(b.branchName)),
  ]);
  // Per-branch verdict comes from the actual 1:1 diff, not just
  // totals — offsetting count/amount differences must not look clean.
  const missingByBranch = new Map<string, number>();
  for (const l of missingInNew) {
    const name = formatBranchKoreanName(l.branch);
    missingByBranch.set(name, (missingByBranch.get(name) ?? 0) + 1);
  }
  const extraByBranch = new Map<string, number>();
  for (const b of extraInNew) {
    const name = formatBranchKoreanName(b.branchName);
    extraByBranch.set(name, (extraByBranch.get(name) ?? 0) + 1);
  }
  const byBranch: BranchRecon[] = [...branchNames].sort().map((branch) => {
    const lRows = legacy.filter((l) => formatBranchKoreanName(l.branch) === branch);
    const nRows = current.filter((b) => formatBranchKoreanName(b.branchName) === branch);
    const dirty =
      (missingByBranch.get(branch) ?? 0) + (extraByBranch.get(branch) ?? 0) > 0;
    return {
      branch,
      legacyCount: lRows.length,
      newCount: nRows.length,
      legacyAmount: sum(lRows),
      newAmount: sum(nRows),
      status: dirty ? "mismatch" : "match",
    };
  });

  const clean = missingInNew.length === 0 && extraInNew.length === 0;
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
    clean,
    byBranch,
  };
}
