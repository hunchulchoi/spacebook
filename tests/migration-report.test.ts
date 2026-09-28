import { describe, it, expect, afterEach } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import path from "node:path";
import {
  parseLedgerCsv,
  reconcile,
  ledgerKey,
  ledgerFilePath,
  type LegacyRow,
} from "@/lib/migration-report";
import type { BookingRow } from "@/lib/admin-bookings";

const CSV = `legacy_id,branch,room,guest,start,end,amount
L-1,강남,A룸,홍길동,2030-06-01 10:00,2030-06-01 12:00,30000
L-2,강남,B룸,"김, 철수",2030-06-01 13:00,2030-06-01 15:00,50000
L-3,잠실,A룸,이영희,2030-06-02 09:00,2030-06-02 10:00,20000
`;

const bk = (
  branch: string,
  room: string,
  s: string,
  e: string,
  amount: number,
  id = `${branch}-${room}-${s}`,
): BookingRow => ({
  id,
  roomName: room,
  branchName: branch,
  startAt: new Date(`${s.replace(" ", "T")}:00+09:00`),
  endAt: new Date(`${e.replace(" ", "T")}:00+09:00`),
  guestName: "x",
  status: "confirmed",
  totalPrice: amount,
});

describe("parseLedgerCsv", () => {
  it("parses rows incl. quoted commas", () => {
    const { rows, errors } = parseLedgerCsv(CSV);
    expect(errors).toEqual([]);
    expect(rows.length).toBe(3);
    expect(rows[0].legacyId).toBe("L-1");
    expect(rows[1].guest).toBe("김, 철수");
    expect(rows[0].amount).toBe(30000);
    expect(rows[0].start.toISOString()).toContain("2030-06-01T01:00");
  });

  it("collects errors for malformed rows and keeps parsing", () => {
    const { rows, errors } = parseLedgerCsv(
      CSV + "L-bad,강남,A룸,홍,notadate,2030-06-01 12:00,30000\n" +
        "L-bad2,강남,A룸,홍,2030-06-01 10:00,2030-06-01 12:00,abc\n",
    );
    expect(rows.length).toBe(3);
    expect(errors.length).toBe(2);
    expect(errors[0]).toContain("L-bad");
  });

  it("missing header column -> single error, no rows", () => {
    const { rows, errors } = parseLedgerCsv("a,b,c\n1,2,3\n");
    expect(rows.length).toBe(0);
    expect(errors.length).toBe(1);
  });

  it("end <= start is rejected", () => {
    const { errors } = parseLedgerCsv(
      `legacy_id,branch,room,guest,start,end,amount
L-x,강남,A룸,홍,2030-06-01 12:00,2030-06-01 10:00,10000\n`,
    );
    expect(errors.length).toBe(1);
  });

  it("empty file and header-only file produce errors, not an empty ledger", () => {
    expect(parseLedgerCsv("").errors).toContain("empty file");
    const { rows, errors } = parseLedgerCsv(
      "legacy_id,branch,room,guest,start,end,amount\n",
    );
    expect(rows).toEqual([]);
    expect(errors).toContain("no data rows");
  });

  it("flags unterminated quoted fields", () => {
    const { errors } = parseLedgerCsv(
      `legacy_id,branch,room,guest,start,end,amount
L-1,강남,A룸,"홍길동,2030-06-01 10:00,2030-06-01 12:00,30000\n`,
    );
    expect(errors).toContain("unterminated quoted field");
  });

  it("rejects rows with more fields than the header", () => {
    const { rows, errors } = parseLedgerCsv(
      `legacy_id,branch,room,guest,start,end,amount
L-1,강남,A룸,홍,2030-06-01 10:00,2030-06-01 12:00,30000,extra\n`,
    );
    expect(rows.length).toBe(0);
    expect(errors.length).toBe(1);
    expect(errors[0]).toContain("expected 7 fields");
  });

  it("accepts thousand-separated amounts like \"30,000\"", () => {
    const { rows, errors } = parseLedgerCsv(
      `legacy_id,branch,room,guest,start,end,amount
L-1,강남,A룸,홍,2030-06-01 10:00,2030-06-01 12:00,"30,000"\n`,
    );
    expect(errors).toEqual([]);
    expect(rows[0].amount).toBe(30000);
  });

  it("rejects nonexistent KST wall times at minute precision", () => {
    const { errors } = parseLedgerCsv(
      `legacy_id,branch,room,guest,start,end,amount
L-1,강남,A룸,홍,2030-06-01 10:99,2030-06-01 12:00,30000\n`,
    );
    expect(errors.length).toBe(1);
  });
});

describe("ledgerKey", () => {
  it("is stable for the same logical booking", () => {
    const row: LegacyRow = {
      legacyId: "L-1",
      branch: "강남",
      room: "A룸",
      guest: "홍",
      start: new Date("2030-06-01T10:00:00+09:00"),
      end: new Date("2030-06-01T12:00:00+09:00"),
      amount: 30000,
    };
    expect(ledgerKey(row)).toBe(
      ledgerKey({ ...row, legacyId: "L-9" } as LegacyRow), // id not part of key
    );
  });
});

describe("reconcile", () => {
  const legacy = parseLedgerCsv(CSV).rows;

  it("all matched -> clean summary", () => {
    const current = [
      bk("강남", "A룸", "2030-06-01 10:00", "2030-06-01 12:00", 30000),
      bk("강남", "B룸", "2030-06-01 13:00", "2030-06-01 15:00", 50000),
      bk("잠실", "A룸", "2030-06-02 09:00", "2030-06-02 10:00", 20000),
    ];
    const r = reconcile(legacy, current);
    expect(r.matched).toBe(3);
    expect(r.matchRate).toBe(1);
    expect(r.clean).toBe(true);
    expect(r.missingInNew.length).toBe(0);
    expect(r.extraInNew.length).toBe(0);
    expect(r.legacyAmount).toBe(100000);
    expect(r.newAmount).toBe(100000);
    expect(r.amountDiff).toBe(0);
  });

  it("detects missing-in-new, extra-in-new, and amount diff", () => {
    const current = [
      bk("강남", "A룸", "2030-06-01 10:00", "2030-06-01 12:00", 30000),
      bk("강남", "C룸", "2030-06-03 09:00", "2030-06-03 10:00", 9999), // extra
    ];
    const r = reconcile(legacy, current);
    expect(r.matched).toBe(1);
    expect(r.missingInNew.map((m) => m.legacyId).sort()).toEqual([
      "L-2",
      "L-3",
    ]);
    expect(r.extraInNew.length).toBe(1);
    expect(r.newAmount).toBe(39999);
    expect(r.amountDiff).toBe(100000 - 39999);
  });

  it("amount mismatch on same slot counts as unmatched both ways", () => {
    const current = [
      bk("강남", "A룸", "2030-06-01 10:00", "2030-06-01 12:00", 29000),
    ];
    const r = reconcile(
      [legacy[0]],
      current,
    );
    expect(r.matched).toBe(0);
    expect(r.missingInNew.length).toBe(1);
    expect(r.extraInNew.length).toBe(1);
  });

  it("by-branch aggregates counts and amounts on both sides", () => {
    const current = [
      bk("강남", "A룸", "2030-06-01 10:00", "2030-06-01 12:00", 30000),
      bk("잠실", "A룸", "2030-06-02 09:00", "2030-06-02 10:00", 20000),
      bk("신촌", "A룸", "2030-06-03 09:00", "2030-06-03 10:00", 10000),
    ];
    const r = reconcile(legacy, current);
    const gangnam = r.byBranch.find((b) => b.branch === "강남")!;
    expect(gangnam.legacyCount).toBe(2);
    expect(gangnam.newCount).toBe(1);
    expect(gangnam.legacyAmount).toBe(80000);
    expect(gangnam.newAmount).toBe(30000);
    expect(gangnam.status).toBe("mismatch");
    const jamsil = r.byBranch.find((b) => b.branch === "잠실")!;
    expect(jamsil.status).toBe("match");
    expect(r.byBranch.find((b) => b.branch === "신촌")!.status).toBe(
      "mismatch",
    );
  });

  it("handles duplicate ledger keys as a multiset", () => {
    const dup: LegacyRow = { ...legacy[0], legacyId: "L-dup" };
    const current = [
      bk("강남", "A룸", "2030-06-01 10:00", "2030-06-01 12:00", 30000),
    ];
    const r = reconcile([legacy[0], dup], current);
    expect(r.matched).toBe(1);
    expect(r.missingInNew.map((m) => m.legacyId)).toEqual(["L-dup"]);
  });

  it("equal branch totals with different slots still report mismatch", () => {
    // Same count + same amount, but one booking sits in a different room —
    // totals offset and must NOT read as a clean 1:1 match.
    const l2: LegacyRow = {
      ...legacy[0],
      legacyId: "L-alt",
      room: "B룸",
      start: new Date("2030-06-01T13:00:00+09:00"),
      end: new Date("2030-06-01T15:00:00+09:00"),
    };
    const current = [
      bk("강남", "A룸", "2030-06-01 10:00", "2030-06-01 12:00", 30000),
      bk("강남", "C룸", "2030-06-01 16:00", "2030-06-01 18:00", 30000),
    ];
    const r = reconcile([legacy[0], l2], current);
    const gangnam = r.byBranch.find((b) => b.branch === "강남")!;
    expect(gangnam.legacyCount).toBe(2);
    expect(gangnam.newCount).toBe(2);
    expect(gangnam.legacyAmount).toBe(gangnam.newAmount);
    expect(gangnam.status).toBe("mismatch");
    expect(r.clean).toBe(false);
  });

  it("clean is false when extra bookings exist even at 100% match", () => {
    const current = [
      bk("강남", "A룸", "2030-06-01 10:00", "2030-06-01 12:00", 30000),
      bk("강남", "Z룸", "2030-06-05 09:00", "2030-06-05 10:00", 5000),
    ];
    const r = reconcile([legacy[0]], current);
    expect(r.matchRate).toBe(1);
    expect(r.clean).toBe(false);
  });
});

describe("real fixture (fixtures/legacy-ledger.csv)", () => {
  const text = readFileSync(
    path.join(process.cwd(), "fixtures", "legacy-ledger.csv"),
    "utf-8",
  );

  it("loads the 100-row sample cleanly", () => {
    const { rows, errors } = parseLedgerCsv(text);
    expect(errors).toEqual([]);
    expect(rows.length).toBe(100);
    expect(new Set(rows.map((r) => r.legacyId)).size).toBe(100);
    expect(new Set(rows.map(ledgerKey)).size).toBe(100); // no key collisions
  });

  it("self-reconciles: a DB mirroring the fixture is fully clean", () => {
    const { rows } = parseLedgerCsv(text);
    const current: BookingRow[] = rows.map((l) => ({
      id: l.legacyId,
      roomName: l.room,
      branchName: l.branch,
      startAt: l.start,
      endAt: l.end,
      guestName: l.guest,
      status: "confirmed",
      totalPrice: l.amount,
    }));
    const r = reconcile(rows, current);
    expect(r.clean).toBe(true);
    expect(r.matched).toBe(100);
    expect(r.matchRate).toBe(1);
    expect(r.amountDiff).toBe(0);
    expect(r.byBranch.every((b) => b.status === "match")).toBe(true);
  });
});

// --- ledger file resolution (no DB needed — page returns before createDb) ---
describe("ledgerFilePath", () => {
  const ORIG = process.env.LEGACY_LEDGER_PATH;
  afterEach(() => {
    if (ORIG === undefined) delete process.env.LEGACY_LEDGER_PATH;
    else process.env.LEGACY_LEDGER_PATH = ORIG;
  });

  it("defaults to the bundled fixture under the project root", () => {
    delete process.env.LEGACY_LEDGER_PATH;
    expect(ledgerFilePath()).toBe(
      path.join(process.cwd(), "fixtures", "legacy-ledger.csv"),
    );
  });

  it("honours the LEGACY_LEDGER_PATH override for mounted operator files", () => {
    process.env.LEGACY_LEDGER_PATH = "/data/ledger/prod.csv";
    expect(ledgerFilePath()).toBe("/data/ledger/prod.csv");
  });

  it("treats an empty override as unset", () => {
    process.env.LEGACY_LEDGER_PATH = "";
    expect(ledgerFilePath()).toBe(
      path.join(process.cwd(), "fixtures", "legacy-ledger.csv"),
    );
  });

  it("treats a whitespace-only override as unset", () => {
    process.env.LEGACY_LEDGER_PATH = "   ";
    expect(ledgerFilePath()).toBe(
      path.join(process.cwd(), "fixtures", "legacy-ledger.csv"),
    );
  });
});

describe("AdminMigrationPage error path", () => {
  const ORIG = process.env.LEGACY_LEDGER_PATH;
  afterEach(() => {
    if (ORIG === undefined) delete process.env.LEGACY_LEDGER_PATH;
    else process.env.LEGACY_LEDGER_PATH = ORIG;
  });

  it("shows actionable guidance when the ledger file is missing", async () => {
    process.env.LEGACY_LEDGER_PATH = "/nonexistent/missing-ledger.csv";
    const { default: Page } = await import(
      "@/app/(admin)/admin/migration/page"
    );
    const html = renderToStaticMarkup(await Page());
    expect(html).toContain("원장 파일을 읽을 수 없습니다");
    // the resolved path and the env var that remaps it
    expect(html).toContain("/nonexistent/missing-ledger.csv");
    expect(html).toContain("LEGACY_LEDGER_PATH");
  });
});

describe("Docker image", () => {
  it("ships the bundled fixture so /admin/migration works in production", () => {
    const dockerfile = readFileSync(
      path.join(process.cwd(), "Dockerfile"),
      "utf-8",
    );
    expect(dockerfile).toMatch(/\/app\/fixtures\s+\.\/fixtures/);
  });
});

// --- DB-backed page render (skipped without DATABASE_URL) ---
process.loadEnvFile?.();
const runPage = process.env.DATABASE_URL ? describe : describe.skip;

runPage("AdminMigrationPage (DB)", () => {
  it("renders summary, per-branch table, and diff lists", async () => {
    const { default: Page } = await import(
      "@/app/(admin)/admin/migration/page"
    );
    const html = renderToStaticMarkup(await Page());
    for (const s of [
      "레거시 데이터 대사",
      "레거시 원장",
      "일치율",
      "지점별 대사",
      "신규 DB에 없는 원장 행",
      "원장에 없는 신규 예약",
    ]) {
      expect(html).toContain(s);
    }
    // Warm Ops / UX constraints: no native dialogs, no raw palette classes.
    expect(html).not.toMatch(/alert\(|confirm\(|prompt\(/);
    expect(html).not.toMatch(/bg-(red|blue|green|purple|indigo)-\d/);
    // 지점명 셀은 nowrap — 모바일에서 한 글자씩 끊기던 회귀 (issue #49)
    expect(html).toMatch(/whitespace-nowrap px-3 py-2.5[^>]*>[^<]+<\/td>/);
    // 결과 배지(일치/불일치)와 금액 셀도 nowrap — 배지가 한 글자씩 세로로
    // 쌓이고 금액의 '원'이 줄바꿈되던 회귀 (issue #53)
    expect(html).toMatch(
      /inline-block whitespace-nowrap rounded-chip[^>]*>(일치|불일치)</,
    );
    expect(html).toMatch(
      /whitespace-nowrap tabular-nums[^>]*>[^<]*원<\/td>/,
    );
    // 요약 카드와 차이 목록의 금액도 nowrap
    expect(html).toMatch(
      /whitespace-nowrap text-\[22px\] font-semibold/,
    );
    expect(html).toMatch(
      /<span class="whitespace-nowrap">[^<]*원<\/span>/,
    );
  });
});
