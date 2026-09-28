import { describe, it, expect, vi, beforeAll, afterAll } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh() {}, push() {}, replace() {} }),
}));
// server actions can't render in vitest — stub the module
vi.mock("@/app/(admin)/admin/grid/actions", () => ({
  createBlock: async () => ({ ok: true }),
  adminCreateBooking: async () => ({ ok: true }),
  moveBookingAction: async () => ({ ok: true }),
  cancelBookingAction: async () => ({
    ok: true,
    refundRate: 100,
    refundAmount: 30000,
  }),
}));

import { AdminDayGrid } from "@/components/admin-day-grid";
import { RefundGauge } from "@/components/refund-gauge";

// UTC ms of KST midnight 2030-06-01 (= May 31 15:00Z)
const day0 = Date.UTC(2030, 4, 31, 15);

const props = {
  branchId: "b1",
  rooms: [
    { id: "r1", name: "A룸", capacity: 4, hourlyPrice: 15000 },
    { id: "r2", name: "B룸", capacity: 8, hourlyPrice: 25000 },
  ],
  bookings: [
    {
      id: "bk1",
      roomId: "r1",
      start: new Date(day0 + 10 * 3600_000).toISOString(),
      end: new Date(day0 + 12 * 3600_000).toISOString(),
      status: "confirmed" as const,
      partySize: 3,
      totalPrice: 30000,
      customerName: "홍길동",
    },
  ],
  dayStartUtcMs: day0,
  dayLabel: "6월 1일 (일)",
  openHour: 9,
  closeHour: 22,
  prevHref: "/admin/grid?day=-1",
  nextHref: "/admin/grid?day=1",
};

const html = renderToStaticMarkup(createElement(AdminDayGrid, props));

describe("AdminDayGrid", () => {
  it("renders grid role + room rows", () => {
    expect(html).toContain('role="grid"');
    expect(html).toContain("A룸");
    expect(html).toContain("B룸");
    expect(html).toContain("최대 4명");
  });

  it("renders hour headers and day label", () => {
    expect(html).toContain("09:00");
    expect(html).toContain("21:00");
    expect(html).toContain("6월 1일 (일)");
  });

  it("marks booked cells with party size + aria label", () => {
    expect(html).toContain("A룸 10:00 예약됨");
    expect(html).toContain("3명");
    expect(html).toContain("B룸 10:00 예약 가능");
  });

  it("legend + prev/next nav links", () => {
    expect(html).toContain("예약 가능");
    expect(html).toContain("이용 중");
    expect(html).toContain('href="/admin/grid?day=-1"');
    expect(html).toContain('href="/admin/grid?day=1"');
  });

  it("cancel affordance: drawer has 예약 취소, gauge markup exists", () => {
    // drawer/modals mount on interaction; verify the pieces render standalone
    const gauge = renderToStaticMarkup(
      createElement(RefundGauge, { rate: 50 }),
    );
    expect(gauge).toContain("100% 환불");
    expect(gauge).toContain("50% 환불");
    expect(gauge).toContain("환불 불가");
    expect(gauge).toContain("현재 시점");
    expect(gauge).toContain("50% 환불 가능 구간");
  });

  it("renders 영업 외 for cells outside a room's own hours", () => {
    const allBranchHtml = renderToStaticMarkup(
      createElement(AdminDayGrid, {
        ...props,
        rooms: [
          { ...props.rooms[0], openHour: 10, closeHour: 20 },
          props.rooms[1],
        ],
      }),
    );
    expect(allBranchHtml).toContain("A룸 09:00 영업 외");
    expect(allBranchHtml).toContain("A룸 10:00 예약됨");
    expect(allBranchHtml).toContain("B룸 09:00 예약 가능");
  });

  it("mobile header wraps instead of overlapping (issue #47)", () => {
    // 제목·알림·날짜 컨트롤이 한 줄 flex로 겹치던 회귀 방지
    expect(html).toContain("flex-wrap");
    expect(html).toMatch(/<h1[^>]*break-keep[^>]*>실시간 타임그리드/);
  });

  it("no raw palette classes, no native dialogs", () => {
    expect(html).not.toMatch(
      /(text|bg|border|ring|outline)-(white|black|gray|stone|red|orange|amber|yellow|green|blue|indigo|purple|pink|teal)-\d/,
    );
    expect(html).not.toMatch(/window\.(alert|confirm|prompt)/);
  });
});

// --- DB-backed page render (skipped without DATABASE_URL) ---
process.loadEnvFile?.();
const runPage = process.env.DATABASE_URL ? describe : describe.skip;

runPage("AdminGridPage 전체지점 (DB)", () => {
  // own fixture — the isolated test schema has no seed data (#54);
  // the 전체지점 view needs ≥2 branches with rooms
  let b1 = "";
  let b2 = "";
  const roomIds: string[] = [];
  beforeAll(async () => {
    const { createDb, schema } = await import("@/db");
    const db = createDb();
    const [ba] = await db
      .insert(schema.branches)
      .values({ name: "그리드검증가점" })
      .returning({ id: schema.branches.id });
    const [bb] = await db
      .insert(schema.branches)
      .values({ name: "그리드검증나점" })
      .returning({ id: schema.branches.id });
    [b1, b2] = [ba.id, bb.id];
    for (const bid of [b1, b2]) {
      const [r] = await db
        .insert(schema.rooms)
        .values({ branchId: bid, name: "그리드검증룸", capacity: 4, hourlyPrice: 10000 })
        .returning({ id: schema.rooms.id });
      roomIds.push(r.id);
    }
  });
  afterAll(async () => {
    const { createDb, schema } = await import("@/db");
    const { inArray } = await import("drizzle-orm");
    const db = createDb();
    await db.delete(schema.rooms).where(inArray(schema.rooms.id, roomIds));
    await db.delete(schema.branches).where(inArray(schema.branches.id, [b1, b2]));
  });

  it("?branch=all shows the 전체지점 chip active and rooms from every branch", async () => {
    const { default: Page } = await import(
      "@/app/(admin)/admin/grid/page"
    );
    const html = renderToStaticMarkup(
      await Page({ searchParams: Promise.resolve({ branch: "all" }) }),
    );
    expect(html).toContain("전체지점");
    expect(html).toContain('href="/admin/grid?branch=all&amp;day=0"');
    // active chip carries aria-current
    expect(html).toMatch(
      /<a[^>]*href="\/admin\/grid\?branch=all[^"]*"[^>]*aria-current="true"/,
    );
  });

  it("defaults to 전체지점 when no branch param is given", async () => {
    const { default: Page } = await import(
      "@/app/(admin)/admin/grid/page"
    );
    const html = renderToStaticMarkup(
      await Page({ searchParams: Promise.resolve({}) }),
    );
    expect(html).toMatch(
      /<a[^>]*href="\/admin\/grid\?branch=all[^"]*"[^>]*aria-current="true"/,
    );
    expect(html).toContain("branch=all&amp;day=-1");
  });

  it("keeps branch=all through the day prev/next links", async () => {
    const { default: Page } = await import(
      "@/app/(admin)/admin/grid/page"
    );
    const html = renderToStaticMarkup(
      await Page({ searchParams: Promise.resolve({ branch: "all" }) }),
    );
    expect(html).toContain("branch=all&amp;day=-1");
    expect(html).toContain("branch=all&amp;day=1");
  });
});
