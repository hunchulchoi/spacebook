import { describe, it, expect } from "vitest";
import {
  parseLedgerCsv,
  reconcile,
  ledgerKey,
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
});
