// @vitest-environment jsdom
/**
 * Customer booking timetable — hover tooltips on chips (날짜·시간·상태)
 * and a sticky date header inside the scrollable grid.
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { createElement } from "react";
import { BookingStep } from "@/components/booking-step";

const H = 3600_000;
const d0 = Date.UTC(2030, 0, 5, 15, 0, 0); // KST 2030-01-06 00:00
const d1 = d0 + 24 * H;

const iso = (kstHour: number) => new Date(d0 + kstHour * H).toISOString();

const props = {
  roomId: "r1",
  roomName: "A룸",
  capacity: 6,
  hourlyPrice: 15000,
  openHour: 9,
  closeHour: 18,
  dayStartsUtcMs: [d0, d1] as [number, number],
  nowMs: d0, // KST midnight — every chip is in the future
  bookings: [
    {
      start: iso(12),
      end: iso(13),
      status: "confirmed",
    },
  ],
};

afterEach(cleanup);

describe("BookingStep cell tooltip", () => {
  it("hover on a free chip shows date · time · 예약 가능", () => {
    render(createElement(BookingStep, props));
    const chip = screen.getByRole("button", { name: "09:00" });
    fireEvent.pointerEnter(chip.closest("td")!);
    const tip = screen.getByRole("tooltip");
    expect(tip.textContent).toContain("오늘");
    expect(tip.textContent).toContain("09:00–09:30");
    expect(tip.textContent).toContain("예약 가능");
  });

  it("hover on a taken chip shows 예약됨", () => {
    render(createElement(BookingStep, props));
    // the 12:00 chip is disabled (booked) — the td carries the hover
    const chip = screen.getByRole("button", { name: "12:00" });
    fireEvent.pointerEnter(chip.closest("td")!);
    const tip = screen.getByRole("tooltip");
    expect(tip.textContent).toContain("12:00–12:30");
    expect(tip.textContent).toContain("예약됨");
  });

  it("hover on a past slot shows 지난 시간", () => {
    render(
      createElement(BookingStep, {
        ...props,
        nowMs: d0 + 12 * H, // KST noon — morning slots are past
      }),
    );
    // a past cell renders no button; find its td via the row header
    const rowHeader = screen.getAllByRole("rowheader").find(
      (th) => th.textContent === "09:00",
    )!;
    const td = rowHeader.parentElement!.querySelector("td")!;
    fireEvent.pointerEnter(td);
    const tip = screen.getByRole("tooltip");
    expect(tip.textContent).toContain("09:00–09:30");
    expect(tip.textContent).toContain("지난 시간");
  });

  it("keyboard focus shows the tooltip and links it via aria-describedby", () => {
    render(createElement(BookingStep, props));
    const chip = screen.getByRole("button", { name: "09:30" });
    fireEvent.focus(chip);
    const tip = screen.getByRole("tooltip");
    expect(tip.textContent).toContain("09:30–10:00");
    expect(chip.getAttribute("aria-describedby")).toBe(tip.id);
  });

  it("Escape on a visible tip does not bubble to the drawer closer", () => {
    const onKey = vi.fn();
    window.addEventListener("keydown", onKey);
    render(createElement(BookingStep, props));
    const chip = screen.getByRole("button", { name: "10:00" });
    fireEvent.focus(chip);
    expect(screen.queryByRole("tooltip")).not.toBeNull();
    fireEvent.keyDown(chip, { key: "Escape" });
    expect(screen.queryByRole("tooltip")).toBeNull();
    // the window listener (offcanvas Escape handler) must not see it
    expect(onKey).not.toHaveBeenCalled();
    window.removeEventListener("keydown", onKey);
  });

  it("taken cells expose their status via aria-label (not focusable — "
    .concat("a tabbable cell per blocked slot would blow up the focus trap)"),
    () => {
      render(createElement(BookingStep, props));
      const chip = screen.getByRole("button", { name: "12:00" });
      const td = chip.closest("td")!;
      expect(td.getAttribute("tabindex")).toBeNull();
      expect(td.getAttribute("aria-label")).toContain("예약됨");
    });

  it("does not appear while a drag selection is active", () => {
    render(createElement(BookingStep, props));
    const chip = screen.getByRole("button", { name: "10:00" });
    fireEvent.pointerDown(chip);
    fireEvent.pointerEnter(chip.closest("td")!);
    expect(screen.queryByRole("tooltip")).toBeNull();
  });

  it("picked chips show 선택됨", () => {
    render(createElement(BookingStep, props));
    const chip = screen.getByRole("button", { name: "10:00" });
    fireEvent.click(chip); // expands to the 2h minimum
    fireEvent.pointerEnter(chip.closest("td")!);
    expect(screen.getByRole("tooltip").textContent).toContain("선택됨");
  });

  it("clears on pointerleave, Escape, scroll and pointerdown", () => {
    render(createElement(BookingStep, props));
    const chip = screen.getByRole("button", { name: "10:00" });
    const td = chip.closest("td")!;

    fireEvent.pointerEnter(td);
    expect(screen.queryByRole("tooltip")).not.toBeNull();
    fireEvent.pointerLeave(td);
    expect(screen.queryByRole("tooltip")).toBeNull();

    fireEvent.pointerEnter(td);
    fireEvent.keyDown(chip, { key: "Escape" });
    expect(screen.queryByRole("tooltip")).toBeNull();

    fireEvent.pointerEnter(td);
    const grid = screen.getByRole("grid").parentElement!;
    fireEvent.scroll(grid);
    expect(screen.queryByRole("tooltip")).toBeNull();

    fireEvent.pointerEnter(td);
    fireEvent.pointerDown(chip);
    expect(screen.queryByRole("tooltip")).toBeNull();
  });
});

describe("BookingStep sticky date header", () => {
  it("date header cells stick to the top of the scrollable grid", () => {
    render(createElement(BookingStep, props));
    const grid = screen.getByRole("grid");
    const headerCells = grid.querySelectorAll("thead th");
    expect(headerCells.length).toBeGreaterThan(1);
    for (const th of headerCells) {
      expect(th.className).toContain("sticky");
      expect(th.className).toContain("top-0");
    }
    // the 시간 corner column keeps its left stickiness too
    expect(headerCells[0].className).toContain("left-0");
  });

  it("the grid wrapper scrolls vertically with a capped height", () => {
    render(createElement(BookingStep, props));
    const wrapper = screen.getByRole("grid").parentElement!;
    expect(wrapper.className).toContain("overflow-auto");
    expect(wrapper.className).toMatch(/max-h-/);
  });
});
