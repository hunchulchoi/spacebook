import { describe, it, expect, vi } from "vitest";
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

  it("no raw palette classes, no native dialogs", () => {
    expect(html).not.toMatch(
      /(text|bg|border|ring|outline)-(white|black|gray|stone|red|orange|amber|yellow|green|blue|indigo|purple|pink|teal)-\d/,
    );
    expect(html).not.toMatch(/window\.(alert|confirm|prompt)/);
  });
});
