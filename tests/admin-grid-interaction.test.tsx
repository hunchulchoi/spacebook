// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { createElement } from "react";
import {
  render,
  fireEvent,
  screen,
  act,
  cleanup,
} from "@testing-library/react";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

// jsdom has no PointerEvent — polyfill on top of MouseEvent
class PEvent extends MouseEvent {
  pointerType: string;
  pointerId: number;
  constructor(type: string, init: PointerEventInit = {}) {
    super(type, init);
    this.pointerType = init.pointerType ?? "mouse";
    this.pointerId = init.pointerId ?? 1;
  }
}
(globalThis as { PointerEvent?: unknown }).PointerEvent = PEvent;

const { moveBookingAction, cancelBookingAction } = vi.hoisted(() => ({
  moveBookingAction: vi.fn(async () => ({ ok: true })),
  cancelBookingAction: vi.fn(async () => ({
    ok: true,
    refundRate: 100,
    refundAmount: 30000,
  })),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh() {}, push() {}, replace() {} }),
}));
vi.mock("@/app/(admin)/admin/grid/actions", () => ({
  createBlock: async () => ({ ok: true }),
  adminCreateBooking: async () => ({ ok: true }),
  moveBookingAction,
  cancelBookingAction,
}));

import { AdminDayGrid } from "@/components/admin-day-grid";
import { ToastHost } from "@/components/toast";

const renderGrid = (props: Parameters<typeof AdminDayGrid>[0]) =>
  render(
    createElement(
      "div",
      null,
      createElement(ToastHost),
      createElement(AdminDayGrid, props),
    ),
  );

// UTC ms of KST midnight 2030-06-01 (= May 31 15:00Z)
const day0 = Date.UTC(2030, 4, 31, 15);

const baseProps = {
  branchId: "b1",
  rooms: [
    { id: "r1", name: "A룸", capacity: 4, hourlyPrice: 15000 },
    { id: "r2", name: "B룸", capacity: 8, hourlyPrice: 25000 },
  ],
  dayStartUtcMs: day0,
  dayLabel: "6월 1일 (일)",
  openHour: 9,
  closeHour: 22,
  prevHref: "/admin/grid?day=-1",
  nextHref: "/admin/grid?day=1",
  pollMs: 60_000, // don't poll during tests
};

const bk1 = {
  id: "11111111-1111-4111-8111-111111111111",
  roomId: "r1",
  start: new Date(day0 + 10 * 3600_000).toISOString(), // 10:00
  end: new Date(day0 + 12 * 3600_000).toISOString(), // 12:00
  status: "confirmed" as const,
  partySize: 3,
  totalPrice: 30000,
  customerName: "홍길동",
};

const cellBtn = (room: string, time: string, label: string) =>
  screen.getByRole("button", { name: `${room} ${time} ${label}` });

const tap = (el: Element) => {
  fireEvent.pointerDown(el, { clientX: 5, clientY: 5 });
  fireEvent.pointerUp(window);
  fireEvent.click(el);
};

const drag = (from: Element, to: Element) => {
  fireEvent.pointerDown(from, { clientX: 5, clientY: 5 });
  fireEvent.pointerMove(window, { clientX: 40, clientY: 5 }); // >6px → drag on
  fireEvent.pointerEnter(to);
  fireEvent.pointerUp(window);
};

beforeEach(() => {
  vi.clearAllMocks();
});
afterEach(cleanup);

describe("AdminDayGrid interactions", () => {
  it("plain tap on booked cell opens detail drawer, not confirm modal", async () => {
    renderGrid({ ...baseProps, bookings: [bk1] });
    await act(async () => tap(cellBtn("A룸", "10:00", "예약됨")));
    expect(screen.getByText("예약 상세")).toBeTruthy();
    expect(screen.queryByText("예약 시간 변경")).toBeNull();
    expect(moveBookingAction).not.toHaveBeenCalled();
  });

  it("drag to empty cell → confirm modal → confirm calls moveBookingAction", async () => {
    renderGrid({ ...baseProps, bookings: [bk1] });
    await act(async () =>
      drag(cellBtn("A룸", "10:00", "예약됨"), cellBtn("A룸", "13:00", "예약 가능")),
    );
    const dlg = screen.getByRole("dialog", { name: "예약 변경 확인" });
    expect(dlg.textContent).toContain("13:00–15:00"); // 2h duration kept
    await act(async () => {
      fireEvent.click(screen.getByText("변경 확정"));
    });
    expect(moveBookingAction).toHaveBeenCalledWith({
      bookingId: bk1.id,
      startAt: new Date(day0 + 13 * 3600_000).toISOString(),
      endAt: new Date(day0 + 15 * 3600_000).toISOString(),
    });
  });

  it("drag from last cell resizes the end", async () => {
    renderGrid({ ...baseProps, bookings: [bk1] });
    // 11:30 is the last cell of 10:00–12:00
    await act(async () =>
      drag(cellBtn("A룸", "11:30", "예약됨"), cellBtn("A룸", "13:00", "예약 가능")),
    );
    const dlg = screen.getByRole("dialog", { name: "예약 변경 확인" });
    expect(dlg.textContent).toContain("10:00–13:30"); // end extended
    await act(async () => {
      fireEvent.click(screen.getByText("변경 확정"));
    });
    expect(moveBookingAction).toHaveBeenCalledWith(
      expect.objectContaining({
        endAt: new Date(day0 + 13.5 * 3600_000).toISOString(),
      }),
    );
  });

  it("drop on occupied range → error toast, no modal, no action", async () => {
    const bk2 = {
      ...bk1,
      id: "22222222-2222-4222-8222-222222222222",
      start: new Date(day0 + 14 * 3600_000).toISOString(),
      end: new Date(day0 + 15 * 3600_000).toISOString(),
    };
    renderGrid({ ...baseProps, bookings: [bk1, bk2] });
    await act(async () =>
      drag(cellBtn("A룸", "10:00", "예약됨"), cellBtn("A룸", "14:00", "예약됨")),
    );
    expect(screen.queryByText("예약 시간 변경")).toBeNull();
    expect(
      screen.getByText("해당 시간에 다른 예약이 있어 변경할 수 없습니다"),
    ).toBeTruthy();
    expect(moveBookingAction).not.toHaveBeenCalled();
  });

  it("cancel flow: drawer → 취소 modal with gauge → confirm calls action", async () => {
    renderGrid({ ...baseProps, bookings: [bk1] });
    await act(async () => tap(cellBtn("A룸", "10:00", "예약됨")));
    await act(async () => {
      fireEvent.click(screen.getByText("예약 취소"));
    });
    const dlg = screen.getByRole("dialog", { name: "예약 취소 확인" });
    expect(dlg.textContent).toContain("100% 환불"); // gauge
    expect(dlg.textContent).toContain("예상 환불액");
    await act(async () => {
      fireEvent.click(screen.getByText("취소 확정"));
    });
    expect(cancelBookingAction).toHaveBeenCalledWith({ bookingId: bk1.id });
  });

  it("hovering a booked cell shows a tooltip with booking details", async () => {
    renderGrid({ ...baseProps, bookings: [bk1] });
    const cell = cellBtn("A룸", "10:00", "예약됨");
    await act(async () => {
      fireEvent.pointerEnter(cell);
    });
    const tip = screen.getByRole("tooltip");
    expect(tip.textContent).toContain("A룸");
    expect(tip.textContent).toContain("10:00–12:00");
    expect(tip.textContent).toContain("홍길동");
    expect(tip.textContent).toContain("3명");
    expect(tip.textContent).toContain("30,000원");
    await act(async () => {
      fireEvent.pointerLeave(cell);
    });
    expect(screen.queryByRole("tooltip")).toBeNull();
  });

  it("hovering an available cell shows its time range", async () => {
    renderGrid({ ...baseProps, bookings: [] });
    const cell = cellBtn("B룸", "13:00", "예약 가능");
    await act(async () => {
      fireEvent.pointerEnter(cell);
    });
    const tip = screen.getByRole("tooltip");
    expect(tip.textContent).toContain("B룸");
    expect(tip.textContent).toContain("13:00–13:30");
    expect(tip.textContent).toContain("예약 가능");
  });

  it("no tooltip while a drag is in progress", async () => {
    renderGrid({ ...baseProps, bookings: [bk1] });
    const booked = cellBtn("A룸", "10:00", "예약됨");
    await act(async () => {
      fireEvent.pointerDown(booked, { clientX: 5, clientY: 5 });
      fireEvent.pointerMove(window, { clientX: 40, clientY: 5 }); // drag on
      fireEvent.pointerEnter(cellBtn("A룸", "13:00", "예약 가능"));
    });
    expect(screen.queryByRole("tooltip")).toBeNull();
    await act(async () => {
      fireEvent.pointerUp(window);
    });
  });

  it("an open tooltip clears when a drag starts, on scroll, Escape and pointercancel", async () => {
    renderGrid({ ...baseProps, bookings: [bk1] });
    const booked = cellBtn("A룸", "10:00", "예약됨");
    // drag start on another cell clears the open tooltip
    await act(async () => {
      fireEvent.pointerEnter(cellBtn("B룸", "13:00", "예약 가능"));
    });
    expect(screen.getByRole("tooltip")).toBeTruthy();
    await act(async () => {
      fireEvent.pointerDown(booked, { clientX: 5, clientY: 5 });
      fireEvent.pointerMove(window, { clientX: 40, clientY: 5 });
    });
    expect(screen.queryByRole("tooltip")).toBeNull();
    await act(async () => {
      fireEvent.pointerUp(window); // no-op drop — same position, no dialog
    });
    // scroll clears
    await act(async () => {
      fireEvent.pointerEnter(cellBtn("B룸", "13:00", "예약 가능"));
    });
    await act(async () => {
      fireEvent.scroll(window);
    });
    expect(screen.queryByRole("tooltip")).toBeNull();
    // Escape clears
    await act(async () => {
      fireEvent.pointerEnter(cellBtn("B룸", "13:00", "예약 가능"));
    });
    await act(async () => {
      fireEvent.keyDown(window, { key: "Escape" });
    });
    expect(screen.queryByRole("tooltip")).toBeNull();
    // pointercancel clears
    await act(async () => {
      fireEvent.pointerEnter(cellBtn("B룸", "13:00", "예약 가능"));
    });
    await act(async () => {
      fireEvent.pointerCancel(window);
    });
    expect(screen.queryByRole("tooltip")).toBeNull();
  });

  it("tooltip hides while the detail drawer is open", async () => {
    renderGrid({ ...baseProps, bookings: [bk1] });
    const cell = cellBtn("A룸", "10:00", "예약됨");
    await act(async () => {
      fireEvent.pointerEnter(cell);
    });
    expect(screen.getByRole("tooltip")).toBeTruthy();
    await act(async () => tap(cell));
    expect(screen.getByText("예약 상세")).toBeTruthy();
    expect(screen.queryByRole("tooltip")).toBeNull();
  });

  it("tooltip re-derives the cell after data refresh — no stale booking", async () => {
    const { rerender } = renderGrid({ ...baseProps, bookings: [bk1] });
    await act(async () => {
      fireEvent.pointerEnter(cellBtn("A룸", "10:00", "예약됨"));
    });
    expect(screen.getByRole("tooltip").textContent).toContain("홍길동");
    // booking moved away — the same cell is now just "예약 가능"
    rerender(
      createElement(
        "div",
        null,
        createElement(ToastHost),
        createElement(AdminDayGrid, { ...baseProps, bookings: [] }),
      ),
    );
    const tip = screen.getByRole("tooltip");
    expect(tip.textContent).toContain("예약 가능");
    expect(tip.textContent).not.toContain("홍길동");
  });

  it("hovering buffer and blocked cells shows their tooltip content", async () => {
    renderGrid({
      ...baseProps,
      rooms: [
        { ...baseProps.rooms[0], bufferMinutes: 30 },
        baseProps.rooms[1],
      ],
      bookings: [
        bk1,
        {
          ...bk1,
          id: "33333333-3333-4333-8333-333333333333",
          roomId: "r2",
          status: "blocked" as const,
          customerName: null,
          blockReason: "냉난방 점검",
        },
      ],
    });
    await act(async () => {
      fireEvent.pointerEnter(cellBtn("A룸", "12:00", "청소 버퍼"));
    });
    const buf = screen.getByRole("tooltip");
    expect(buf.textContent).toContain("청소 버퍼");
    expect(buf.textContent).toContain("12:00–12:30");
    await act(async () => {
      fireEvent.pointerLeave(cellBtn("A룸", "12:00", "청소 버퍼"));
      fireEvent.pointerEnter(cellBtn("B룸", "10:00", "차단됨"));
    });
    const blk = screen.getByRole("tooltip");
    expect(blk.textContent).toContain("차단됨");
    expect(blk.textContent).toContain("냉난방 점검");
  });

  it("notification permission button requests once then hides", async () => {
    const req = vi.fn(async () => "granted" as NotificationPermission);
    (globalThis as { Notification?: unknown }).Notification = {
      permission: "default",
      requestPermission: req,
    };
    renderGrid({ ...baseProps, bookings: [] });
    const btn = screen.getByText("알림 켜기");
    await act(async () => {
      fireEvent.click(btn);
    });
    expect(req).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("알림 켜기")).toBeNull();
    delete (globalThis as { Notification?: unknown }).Notification;
  });
});
