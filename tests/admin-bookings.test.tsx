import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { eq } from "drizzle-orm";
import { createDb } from "@/db";
import * as schema from "@/db/schema";
import {
  parseBookingFilters,
  kstDayStartMs,
  formatKst,
  csvCell,
  bookingsToCsv,
  csvFilename,
  fetchBookingRows,
  ilikePattern,
  type BookingRow,
} from "@/lib/admin-bookings";
import { AdminBookingsTable } from "@/components/admin-bookings-table";

const UUID = "123e4567-e89b-42d3-a456-426614174000";

describe("parseBookingFilters", () => {
  it("empty params -> no filters", () => {
    expect(parseBookingFilters({})).toEqual({});
  });

  it("accepts a valid status, rejects unknown", () => {
    expect(parseBookingFilters({ status: "confirmed" }).status).toBe(
      "confirmed",
    );
    expect(parseBookingFilters({ status: "bogus" }).status).toBeUndefined();
    expect(
      parseBookingFilters({ status: ["confirmed", "cancelled"] }).status,
    ).toBeUndefined();
  });

  it("accepts YYYY-MM-DD dates, rejects garbage", () => {
    const f = parseBookingFilters({ from: "2030-06-01", to: "2030-06-30" });
    expect(f.from).toBe("2030-06-01");
    expect(f.to).toBe("2030-06-30");
    expect(parseBookingFilters({ from: "06/01" }).from).toBeUndefined();
    expect(parseBookingFilters({ from: "2030-13-40" }).from).toBeUndefined();
    expect(parseBookingFilters({ from: "2030-02-30" }).from).toBeUndefined();
  });

  it("swaps from/to when inverted", () => {
    const f = parseBookingFilters({ from: "2030-06-30", to: "2030-06-01" });
    expect(f.from).toBe("2030-06-01");
    expect(f.to).toBe("2030-06-30");
  });

  it("accepts a uuid branch, rejects non-uuid", () => {
    expect(parseBookingFilters({ branch: UUID }).branchId).toBe(UUID);
    expect(
      parseBookingFilters({ branch: "not-a-uuid" }).branchId,
    ).toBeUndefined();
  });

  it("accepts a trimmed q, rejects blank/array/oversized", () => {
    expect(parseBookingFilters({ q: "  김예약 " }).q).toBe("김예약");
    expect(parseBookingFilters({ q: "" }).q).toBeUndefined();
    expect(parseBookingFilters({ q: "   " }).q).toBeUndefined();
    expect(parseBookingFilters({ q: ["a", "b"] }).q).toBeUndefined();
    expect(parseBookingFilters({ q: "x".repeat(101) }).q).toBeUndefined();
  });

  it("accepts whitelisted sort/dir, rejects unknown values", () => {
    const f = parseBookingFilters({ sort: "amount", dir: "asc" });
    expect(f.sort).toBe("amount");
    expect(f.dir).toBe("asc");
    expect(parseBookingFilters({ sort: "bogus" }).sort).toBeUndefined();
    expect(
      parseBookingFilters({ sort: "amount", dir: "sideways" }).dir,
    ).toBeUndefined();
    expect(parseBookingFilters({ sort: ["start"] }).sort).toBeUndefined();
  });
});

describe("ilikePattern", () => {
  it("wraps the term in % wildcards", () => {
    expect(ilikePattern("abc")).toBe("%abc%");
  });

  it("escapes LIKE wildcards and the escape char so they stay literal", () => {
    expect(ilikePattern("100%")).toBe("%100\\%%");
    expect(ilikePattern("a_b")).toBe("%a\\_b%");
    expect(ilikePattern("c\\d")).toBe("%c\\\\d%");
  });
});

describe("kstDayStartMs / formatKst", () => {
  it("KST midnight is 15:00 UTC of the previous day", () => {
    expect(kstDayStartMs("2030-06-01")).toBe(Date.UTC(2030, 4, 31, 15));
  });

  it("formatKst renders KST wall time", () => {
    // 2030-06-01 00:00 KST = 2030-05-31 15:00 UTC
    expect(formatKst(new Date(Date.UTC(2030, 4, 31, 15)))).toBe(
      "2030-06-01 00:00",
    );
    expect(formatKst(new Date(Date.UTC(2030, 4, 31, 15, 30, 45)))).toBe(
      "2030-06-01 00:30",
    );
  });
});

describe("csvCell", () => {
  it("passes through plain values", () => {
    expect(csvCell("abc")).toBe("abc");
    expect(csvCell(123)).toBe("123");
  });

  it("quotes comma/quote/newline and doubles inner quotes", () => {
    expect(csvCell("a,b")).toBe('"a,b"');
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    expect(csvCell("a\nb")).toBe('"a\nb"');
    expect(csvCell("a\rb")).toBe('"a\rb"');
  });

  it("guards spreadsheet formula injection", () => {
    expect(csvCell("=1+1")).toBe("'=1+1");
    expect(csvCell("+cmd")).toBe("'+cmd");
    expect(csvCell("@x")).toBe("'@x");
    expect(csvCell("-9")).toBe("'-9");
  });

  it("guards injection hidden behind leading whitespace/control chars", () => {
    expect(csvCell("\t=1+1")).toBe("'\t=1+1");
    expect(csvCell("  =SUM(A1)")).toBe("'  =SUM(A1)");
    expect(csvCell("\r@x")).toBe('"\'\r@x"');
  });

  it("null and undefined both serialize to empty", () => {
    expect(csvCell(null)).toBe("");
    expect(csvCell(undefined)).toBe("");
  });
});

describe("bookingsToCsv", () => {
  const rows: BookingRow[] = [
    {
      id: "bk-1",
      roomName: "A룸",
      branchName: "강남점",
      startAt: new Date(Date.UTC(2030, 4, 31, 15)), // 2030-06-01 00:00 KST
      endAt: new Date(Date.UTC(2030, 4, 31, 17)),
      guestName: "홍길동",
      status: "confirmed",
      totalPrice: 40000,
    },
    {
      id: "bk-2",
      roomName: "B룸, 큰방",
      branchName: "강남점",
      startAt: new Date(Date.UTC(2030, 5, 1, 1)),
      endAt: new Date(Date.UTC(2030, 5, 1, 3)),
      guestName: null,
      status: "blocked",
      totalPrice: 0,
    },
  ];

  it("emits the spec header then one line per row", () => {
    const csv = bookingsToCsv(rows);
    const lines = csv.trimEnd().split(/\r\n/);
    expect(lines[0]).toBe("id,room,start,end,guest,status,amount");
    expect(lines).toHaveLength(3);
    // room carries [branch] prefix; status uses the UI label
    expect(lines[1]).toBe(
      "bk-1,[강남점] A룸,2030-06-01 00:00,2030-06-01 02:00,홍길동,예약 확정,40000",
    );
  });

  it("escapes commas and renders null guest as empty", () => {
    const csv = bookingsToCsv(rows);
    const lines = csv.trimEnd().split(/\r\n/);
    expect(lines[2]).toBe(
      'bk-2,"[강남점] B룸, 큰방",2030-06-01 10:00,2030-06-01 12:00,,차단됨,0',
    );
  });

  it("empty rows -> header only", () => {
    expect(bookingsToCsv([])).toBe("id,room,start,end,guest,status,amount\r\n");
  });
});

describe("csvFilename", () => {
  it("stamps the KST date", () => {
    const now = new Date(Date.UTC(2030, 5, 1, 16)); // 2030-06-02 01:00 KST
    expect(csvFilename(now)).toBe("spacebook-bookings-20300602.csv");
  });
});

describe("AdminBookingsTable", () => {
  const html = renderToStaticMarkup(
    createElement(AdminBookingsTable, {
      rows: [
        {
          id: "bk-1",
          roomName: "A룸",
          branchName: "강남점",
          start: "2030-06-01 10:00",
          end: "2030-06-01 12:00",
          guest: "홍길동",
          status: "confirmed",
          amount: 40000,
        },
        {
          id: "bk-2",
          roomName: "B룸",
          branchName: "강남점",
          start: "2030-06-02 10:00",
          end: "2030-06-02 11:00",
          guest: null,
          status: "cancelled",
          amount: 20000,
        },
        {
          id: "bk-3",
          roomName: "C룸",
          branchName: "홍대점",
          start: "2030-06-03 20:00",
          end: "2030-06-03 21:00",
          guest: "이용객",
          status: "in_use",
          amount: 15000,
        },
        {
          id: "bk-4",
          roomName: "D룸",
          branchName: "홍대점",
          start: "2030-06-04 09:00",
          end: "2030-06-04 10:00",
          guest: null,
          status: "blocked",
          amount: 0,
        },
      ],
    }),
  );

  it("renders spec columns and row data", () => {
    for (const h of ["예약 ID", "룸", "시작", "종료", "예약자", "상태", "금액"]) {
      expect(html).toContain(h);
    }
    expect(html).toContain("A룸");
    expect(html).toContain("홍길동");
    expect(html).toContain("40,000");
    expect(html).toContain("예약 확정");
    expect(html).toContain("취소됨");
    expect(html).toContain("이용 중");
    expect(html).toContain("차단됨");
  });

  it("null guest renders a dash", () => {
    expect(html).toContain("—");
  });

  it("empty state row when no bookings", () => {
    const empty = renderToStaticMarkup(
      createElement(AdminBookingsTable, { rows: [] }),
    );
    expect(empty).toContain("조건에 맞는 예약이 없습니다");
  });

  it("renders a search toolbar that preserves active filters and sort", () => {
    const withSearch = renderToStaticMarkup(
      createElement(AdminBookingsTable, {
        rows: [],
        controls: {
          q: "김예약",
          sort: "amount",
          dir: "asc",
          params: { branch: UUID, status: "confirmed", from: undefined },
        },
      }),
    );
    // server-side GET form back to the list page
    expect(withSearch).toContain('action="/admin/bookings"');
    expect(withSearch).toContain('name="q"');
    expect(withSearch).toContain('value="김예약"');
    // current filters + sort ride along as hidden inputs
    expect(withSearch).toContain(`value="${UUID}"`);
    expect(withSearch).toContain('name="status"');
    expect(withSearch).toContain('name="sort"');
    expect(withSearch).toContain('value="amount"');
    // clearing the search keeps the other filters
    expect(withSearch).toContain("검색 해제");
  });

  it("renders server-side sort links on sortable headers", () => {
    const sorted = renderToStaticMarkup(
      createElement(AdminBookingsTable, {
        rows: [],
        controls: {
          q: "김예약",
          sort: "start",
          dir: "desc",
          params: { branch: UUID, status: "confirmed" },
        },
      }),
    );
    // active column toggles to asc; filters/q ride along in the href
    expect(sorted).toContain("sort=start");
    expect(sorted).toContain("dir=asc");
    expect(sorted).toContain("status=confirmed");
    // 금액 is numeric — first click sorts descending (biggest first)
    expect(sorted).toContain("sort=amount");
    expect(sorted).toContain("dir=desc");
    expect(sorted).toContain('aria-sort="descending"');
    // 예약 ID column stays unsortable
    expect(sorted).not.toContain("sort=id");
  });

  it("hides the clear-search link when no q is active", () => {
    const bare = renderToStaticMarkup(
      createElement(AdminBookingsTable, {
        rows: [],
        controls: { params: {} },
      }),
    );
    expect(bare).toContain('name="q"');
    expect(bare).not.toContain("검색 해제");
  });

  it("escapes the current q inside the markup", () => {
    const evil = renderToStaticMarkup(
      createElement(AdminBookingsTable, {
        rows: [],
        controls: { q: '<img onerror="x">', params: {} },
      }),
    );
    expect(evil).not.toContain('<img onerror="x">');
  });

  it("no raw palette classes, no native dialogs", () => {
    expect(html).not.toMatch(
      /(text|bg|border|ring|outline)-(white|black|gray|stone|red|orange|amber|yellow|green|blue|indigo|purple|pink|teal)-\d/,
    );
    expect(html).not.toMatch(/window\.(alert|confirm|prompt)/);
  });
});

// --- DB-backed query tests (skipped without DATABASE_URL) ---
process.loadEnvFile?.();
const url = process.env.DATABASE_URL;
const run = url ? describe : describe.skip;

run("fetchBookingRows (DB)", () => {
  // createDb honours the isolated test schema — a raw postgres() client
  // would write fixtures to public and leak them on the live site (#54)
  const db = createDb();

  let branchId: string;
  let roomId: string;
  let customerId: string;
  const legacyBranchIds: string[] = [];

  beforeAll(async () => {
    const [b] = await db
      .insert(schema.branches)
      .values({ name: "test-branch-m5" })
      .returning();
    branchId = b.id;
    const [r] = await db
      .insert(schema.rooms)
      .values({ branchId, name: "room-m5", hourlyPrice: 10000 })
      .returning();
    roomId = r.id;
    // legacy-named branches whose *displayed* Korean names differ from
    // the stored ones — mixed case also exercises case-insensitive q
    // aliases; the hongdae/yeoksam pair inverts between raw and
    // display-name ordering, proving branch sort uses display names
    for (const name of [
      "Legacy-Gangnam",
      "legacy-hongdae",
      "legacy-yeoksam",
    ]) {
      const [lb] = await db
        .insert(schema.branches)
        .values({ name })
        .returning();
      legacyBranchIds.push(lb.id);
      const [lr] = await db
        .insert(schema.rooms)
        .values({ branchId: lb.id, name: `room-m5-${name}`, hourlyPrice: 9000 })
        .returning();
      await db.insert(schema.slotBookings).values({
        branchId: lb.id,
        roomId: lr.id,
        startAt: new Date("2031-09-01T10:00:00+09:00"),
        endAt: new Date("2031-09-01T11:00:00+09:00"),
        status: "confirmed",
        partySize: 1,
        totalPrice: 9000,
      });
    }
    const [c] = await db
      .insert(schema.customers)
      .values({ name: "김예약", phone: "010-5555-0001" })
      .returning();
    customerId = c.id;

    const seed = (
      s: string,
      e: string,
      status: string,
      cid?: string,
      price = 20000,
    ) =>
      db.insert(schema.slotBookings).values({
        branchId,
        roomId,
        customerId: cid,
        startAt: new Date(s),
        endAt: new Date(e),
        status,
        partySize: 2,
        totalPrice: price,
      });

    await seed("2031-07-31T23:00:00+09:00", "2031-08-01T01:00:00+09:00", "confirmed", customerId); // overnight
    await seed("2031-08-01T10:00:00+09:00", "2031-08-01T12:00:00+09:00", "confirmed", customerId);
    await seed("2031-08-01T13:00:00+09:00", "2031-08-01T14:00:00+09:00", "cancelled", customerId);
    await seed("2031-08-02T10:00:00+09:00", "2031-08-02T11:00:00+09:00", "blocked", undefined, 5000);
    await seed("2031-08-05T10:00:00+09:00", "2031-08-05T11:00:00+09:00", "confirmed", customerId);
  });

  afterAll(async () => {
    await db.delete(schema.branches).where(eq(schema.branches.id, branchId));
    for (const id of legacyBranchIds) {
      await db.delete(schema.branches).where(eq(schema.branches.id, id));
    }
    await db.delete(schema.customers).where(eq(schema.customers.id, customerId));
  });

  it("returns rows with room/guest joined, newest first", async () => {
    const rows = await fetchBookingRows(db, { branchId });
    expect(rows.length).toBe(5);
    expect(rows[0].startAt.getTime()).toBeGreaterThan(
      rows[1].startAt.getTime(),
    );
    expect(rows[0].roomName).toBe("room-m5");
    expect(rows[0].guestName).toBe("김예약");
    expect(rows[0].branchName).toBe("test-branch-m5");
  });

  it("filters by status", async () => {
    const rows = await fetchBookingRows(db, { branchId, status: "confirmed" });
    expect(rows.length).toBe(3);
    expect(rows.every((r) => r.status === "confirmed")).toBe(true);
  });

  it("filters by KST date range incl. overnight overlap", async () => {
    const rows = await fetchBookingRows(db, {
      branchId,
      from: "2031-08-01",
      to: "2031-08-01",
    });
    // overnight (23:00→01:00) + 10:00 confirmed + 13:00 cancelled
    expect(rows.length).toBe(3);
  });

  it("single-sided filters: from-only open-ended, to-only catches the overnight tail", async () => {
    const fromOnly = await fetchBookingRows(db, {
      branchId,
      from: "2031-08-02",
    });
    expect(fromOnly.length).toBe(2); // blocked 8-02 + confirmed 8-05
    const toOnly = await fetchBookingRows(db, { branchId, to: "2031-07-31" });
    expect(toOnly.length).toBe(1); // only the overnight booking
    expect(toOnly[0].status).toBe("confirmed");
  });

  it("blocked bookings have null guest", async () => {
    const rows = await fetchBookingRows(db, { branchId, status: "blocked" });
    expect(rows.length).toBe(1);
    expect(rows[0].guestName).toBeNull();
  });

  it("q searches guest / room / branch names", async () => {
    const byGuest = await fetchBookingRows(db, { branchId, q: "김예약" });
    expect(byGuest.length).toBe(4);
    expect(byGuest.every((r) => r.guestName === "김예약")).toBe(true);

    const byRoom = await fetchBookingRows(db, { branchId, q: "room-m5" });
    expect(byRoom.length).toBe(5);

    const byBranch = await fetchBookingRows(db, { q: "test-branch-m5" });
    expect(byBranch.length).toBe(5);

    const noHit = await fetchBookingRows(db, { branchId, q: "없는예약" });
    expect(noHit.length).toBe(0);
  });

  it("q matches a booking-id prefix (the 8-char id shown in the grid)", async () => {
    const [first] = await fetchBookingRows(db, {
      branchId,
      status: "blocked",
    });
    const rows = await fetchBookingRows(db, {
      branchId,
      q: first.id.slice(0, 8),
    });
    expect(rows.some((r) => r.id === first.id)).toBe(true);
  });

  it("q treats LIKE wildcards as literals, not patterns", async () => {
    // a bare % would match every row if it weren't escaped
    const pct = await fetchBookingRows(db, { branchId, q: "%" });
    expect(pct.length).toBe(0);
    const under = await fetchBookingRows(db, { branchId, q: "_" });
    expect(under.length).toBe(0);
  });

  it("q composes with the other filters", async () => {
    const rows = await fetchBookingRows(db, {
      branchId,
      status: "cancelled",
      q: "김예약",
    });
    expect(rows.length).toBe(1);
    expect(rows[0].status).toBe("cancelled");
  });

  it("q searches the customer phone too", async () => {
    const rows = await fetchBookingRows(db, { branchId, q: "5555-0001" });
    expect(rows.length).toBe(4);
  });

  it("q matches the displayed Korean branch name via legacy aliases", async () => {
    // stored name is "Legacy-Gangnam", the grid shows "강남점"
    const rows = await fetchBookingRows(db, { q: "강남" });
    expect(rows.some((r) => r.branchName === "Legacy-Gangnam")).toBe(true);
  });

  it("q composes with the KST date range", async () => {
    const rows = await fetchBookingRows(db, {
      branchId,
      q: "김예약",
      from: "2031-08-01",
      to: "2031-08-01",
    });
    expect(rows.length).toBe(3); // overnight + 10:00 + 13:00 cancelled
  });

  it("sorts the whole filtered set server-side", async () => {
    const byAmount = await fetchBookingRows(db, {
      branchId,
      sort: "amount",
      dir: "asc",
    });
    expect(byAmount.map((r) => r.totalPrice)).toEqual([
      5000, 20000, 20000, 20000, 20000,
    ]);
    const byAmountDesc = await fetchBookingRows(db, {
      branchId,
      sort: "amount",
      dir: "desc",
    });
    expect(byAmountDesc.at(-1)!.totalPrice).toBe(5000);
    const byStart = await fetchBookingRows(db, {
      branchId,
      sort: "start",
      dir: "asc",
    });
    expect(
      byStart[0].startAt.getTime() < byStart.at(-1)!.startAt.getTime(),
    ).toBe(true);
  });

  it("branch sort follows the displayed Korean name, not the stored id", async () => {
    // "m5" hits the room-m5* rooms across the four seeded branches.
    // Raw asc: hongdae < yeoksam ("h" < "y"); display asc:
    // 역삼점 < 홍대점 — the grid must sort by what it shows.
    // (DB collation puts Hangul before Latin, so 강남점 leads.)
    const rows = await fetchBookingRows(db, {
      q: "m5",
      sort: "branch",
      dir: "asc",
    });
    const ours = rows
      .filter((r) =>
        [
          "test-branch-m5",
          "Legacy-Gangnam",
          "legacy-hongdae",
          "legacy-yeoksam",
        ].includes(r.branchName),
      )
      .map((r) => r.branchName);
    expect(ours).toEqual([
      "Legacy-Gangnam", // 강남점
      "legacy-yeoksam", // 역삼점
      "legacy-hongdae", // 홍대점 — raw order would put this before yeoksam
      "test-branch-m5",
      "test-branch-m5",
      "test-branch-m5",
      "test-branch-m5",
      "test-branch-m5",
    ]);
  });

  it("status sort follows the booking workflow order", async () => {
    // BOOKING_STATUSES rank: confirmed < in_use < cancelled < blocked —
    // collation-free, unlike sorting raw codes or Korean labels.
    const rows = await fetchBookingRows(db, {
      branchId,
      sort: "status",
      dir: "asc",
    });
    expect(rows.map((r) => r.status)).toEqual([
      "confirmed",
      "confirmed",
      "confirmed",
      "cancelled",
      "blocked",
    ]);
  });

  it("guest sort keeps the null-guest blocked row last both ways", async () => {
    const ascRows = await fetchBookingRows(db, {
      branchId,
      sort: "guest",
      dir: "asc",
    });
    const descRows = await fetchBookingRows(db, {
      branchId,
      sort: "guest",
      dir: "desc",
    });
    expect(ascRows.at(-1)!.guestName).toBeNull();
    expect(descRows.at(-1)!.guestName).toBeNull();
  });

  it("paginates deterministically — no overlap, no drops", async () => {
    const p1 = await fetchBookingRows(
      db,
      { branchId },
      { limit: 2, offset: 0 },
    );
    const p2 = await fetchBookingRows(
      db,
      { branchId },
      { limit: 2, offset: 2 },
    );
    const p3 = await fetchBookingRows(
      db,
      { branchId },
      { limit: 2, offset: 4 },
    );
    expect(p1.length).toBe(2);
    expect(p2.length).toBe(2);
    expect(p3.length).toBe(1);
    const ids = new Set([...p1, ...p2, ...p3].map((r) => r.id));
    expect(ids.size).toBe(5);
  });

  it("AC: export route CSV is identical to the filtered list query", async () => {
    const { GET } = await import(
      "@/app/(admin)/admin/bookings/export/route"
    );
    const res = await GET(
      new Request(
        `http://t/admin/bookings/export?branch=${branchId}&status=confirmed&from=2031-08-01&to=2031-08-02`,
      ),
    );
    expect(res.headers.get("content-type")).toContain("text/csv");
    expect(res.headers.get("content-disposition")).toContain("attachment");
    const buf = new Uint8Array(await res.arrayBuffer());
    // UTF-8 BOM for Excel
    expect([...buf.slice(0, 3)]).toEqual([0xef, 0xbb, 0xbf]);
    const body = new TextDecoder().decode(buf.subarray(3));
    const rows = await fetchBookingRows(db, {
      branchId,
      status: "confirmed",
      from: "2031-08-01",
      to: "2031-08-02",
    });
    expect(body).toBe(bookingsToCsv(rows));
  });

  it("AC: export honours q and the requested sort order", async () => {
    const { GET } = await import(
      "@/app/(admin)/admin/bookings/export/route"
    );
    const res = await GET(
      new Request(
        `http://t/admin/bookings/export?branch=${branchId}&q=김예약&sort=amount&dir=asc`,
      ),
    );
    const buf = new Uint8Array(await res.arrayBuffer());
    const body = new TextDecoder().decode(buf.subarray(3));
    const rows = await fetchBookingRows(db, {
      branchId,
      q: "김예약",
      sort: "amount",
      dir: "asc",
    });
    expect(rows.length).toBe(4);
    expect(body).toBe(bookingsToCsv(rows));
    // ascending amounts, just like the grid shows
    const amounts = body
      .trimEnd()
      .split(/\r\n/)
      .slice(1)
      .map((l) => Number(l.split(",").at(-1)));
    expect(amounts).toEqual([...amounts].sort((a, b) => a - b));
  });
});
