import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement } from "react";
import { BookingStep } from "@/components/booking-step";

const H = 3600_000;
const d0 = Date.UTC(2030, 0, 5, 15, 0, 0); // KST midnight = UTC 15:00 prev day
const d1 = d0 + 24 * H;

const props = {
  roomId: "r1",
  roomName: "A룸",
  capacity: 6,
  hourlyPrice: 15000,
  openHour: 9,
  closeHour: 12,
  dayStartsUtcMs: [d0, d1] as [number, number],
  bookings: [
    // KST 10:00–11:00 = UTC 01:00–02:00 on the day
    { start: new Date(d0 + 10 * H).toISOString(), end: new Date(d0 + 11 * H).toISOString() },
  ],
};

describe("BookingStep", () => {
  const html = renderToStaticMarkup(createElement(BookingStep, props));

  it("renders mode toggle: hourly + Day + Overnight", () => {
    expect(html).toContain("시간제");
    expect(html).toContain("Day 패키지");
    expect(html).toContain("Overnight 패키지");
  });

  it("renders today/tomorrow toggle", () => {
    expect(html).toContain("오늘");
    expect(html).toContain("내일");
  });

  it("renders 30-min slot chips with taken slots disabled", () => {
    expect(html).toContain("09:00");
    expect(html).toContain("11:30");
    // taken booking 10:00–11:00 → two disabled chips
    expect(html.match(/disabled=""|disabled/g)?.length).toBeGreaterThanOrEqual(2);
  });

  it("renders party stepper and sticky summary", () => {
    expect(html).toContain("인원");
    expect(html).toContain("aria-label=\"인원 증가\"");
    expect(html).toContain("시간을 선택하세요");
    expect(html).toContain("다음");
  });

  it("no multi-datetime select elements", () => {
    expect(html).not.toContain('type="datetime-local"');
    expect(html).not.toContain('type="date"');
  });

  it("no raw palette classes", () => {
    expect(html).not.toMatch(
      /(text|bg|border|ring|outline)-(white|black|gray|stone|red|orange|amber|yellow|green|blue|indigo|purple|pink|teal)-\d/,
    );
  });

  it("disables Day package when its interval overlaps a booking", () => {
    const clashing = renderToStaticMarkup(
      createElement(BookingStep, {
        ...props,
        bookings: [
          {
            start: new Date(d0 + 12 * H).toISOString(),
            end: new Date(d0 + 13 * H).toISOString(),
          },
        ],
      }),
    );
    // Day package button must be disabled (overlap with 12–13 booking)
    const dayBtn = clashing.match(
      /<button[^>]*>([^<]*Day 패키지[^<]*)<\/button>/,
    );
    expect(dayBtn?.[0]).toContain("disabled");
  });

  it("keeps package enabled when no overlap", () => {
    const free = renderToStaticMarkup(
      createElement(BookingStep, { ...props, bookings: [] }),
    );
    const dayBtn = free.match(/<button[^>]*>([^<]*Day 패키지[^<]*)<\/button>/);
    expect(dayBtn?.[0]).not.toContain("disabled");
  });

  it("marks past slots taken via nowMs", () => {
    const noon = d0 + 10.5 * H; // "now" mid-day
    const h = renderToStaticMarkup(
      createElement(BookingStep, { ...props, bookings: [], nowMs: noon }),
    );
    // 09:00 chip should be disabled (past)
    const nine = h.match(/<button[^>]*>09:00<\/button>/);
    expect(nine?.[0]).toContain("disabled");
  });
});
