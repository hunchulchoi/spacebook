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
    { start: new Date(d0 + 10 * H).toISOString(), end: new Date(d0 + 11 * H).toISOString(), status: "confirmed" },
  ],
};

describe("BookingStep", () => {
  const html = renderToStaticMarkup(createElement(BookingStep, props));

  it("renders mode toggle: hourly + Day + Overnight", () => {
    expect(html).toContain("시간제");
    expect(html).toContain("Day 패키지");
    expect(html).toContain("Overnight 패키지");
  });

  it("mode buttons keep labels unbroken and content clears the bottom bar (issue #46)", () => {
    // 예약 방식 버튼은 단어 중간에 끊기지 않는다 (Overnight 패/키지 방지)
    const toggle = html.match(
      /<div[^>]*aria-label="예약 방식"[^>]*>([\s\S]*?)<\/div>/,
    )?.[1] ?? "";
    expect(toggle).not.toBe("");
    for (const btn of toggle.matchAll(/<button[^>]*>/g)) {
      expect(btn[0]).toContain("break-keep");
    }
    // 하단 고정 요약 바(탭 48px + 바 ~80px)보다 큰 하단 패딩 —
    // pb-28(112px)은 사유 문구 끝이 영구적으로 가려졌다
    expect(html).toMatch(/pb-(3[6-9]|[4-9]\d)/);
  });

  it("renders today/tomorrow toggle", () => {
    expect(html).toContain("오늘");
    expect(html).toContain("내일");
  });

  it("renders one date chip per horizon day with weekday labels", () => {
    const days14 = Array.from({ length: 14 }, (_, i) => d0 + i * 24 * H);
    const h = renderToStaticMarkup(
      createElement(BookingStep, {
        ...props,
        dayStartsUtcMs: days14,
        bookings: [],
        nowMs: d0,
      }),
    );
    const thead = h.match(/<thead[^>]*>([\s\S]*?)<\/thead>/)?.[1] ?? "";
    const chips = thead.match(/<button/g)?.length ?? 0;
    expect(chips).toBe(14);
    expect(thead).toContain("오늘");
    expect(thead).toContain("내일");
    // third day shows weekday + date instead of a relative label
    expect(thead).toContain("1/7");
  });

  it("lays slots out as a timetable — a column per day, a row per 30-min slot", () => {
    const days14 = Array.from({ length: 14 }, (_, i) => d0 + i * 24 * H);
    const h = renderToStaticMarkup(
      createElement(BookingStep, {
        ...props,
        dayStartsUtcMs: days14,
        bookings: [],
        nowMs: d0,
      }),
    );
    expect(h).toContain('role="grid"');
    // open 09:00–12:00 → 6 rows, each with a sticky time row-header
    expect(h.match(/<th scope="row"/g)?.length).toBe(6);
    // 14 day columns → 14 cells per row → 84 slot cells
    expect(h.match(/data-chip-idx=/g)?.length).toBe(84);
  });

  it("cells in other day columns carry a date+time accessible label", () => {
    const days14 = Array.from({ length: 14 }, (_, i) => d0 + i * 24 * H);
    const h = renderToStaticMarkup(
      createElement(BookingStep, {
        ...props,
        dayStartsUtcMs: days14,
        bookings: [],
        nowMs: d0,
      }),
    );
    expect(h).toContain('aria-label="내일 · 1/7 09:00');
  });

  it("marks booked cells disabled across all day columns", () => {
    const days14 = Array.from({ length: 14 }, (_, i) => d0 + i * 24 * H);
    const h = renderToStaticMarkup(
      createElement(BookingStep, {
        ...props,
        dayStartsUtcMs: days14,
        nowMs: d0,
        bookings: [
          // day-2 (1/8) 10:00–11:00 booked
          {
            start: new Date(d0 + 2 * 24 * H + 10 * H).toISOString(),
            end: new Date(d0 + 2 * 24 * H + 11 * H).toISOString(),
            status: "confirmed",
          },
        ],
      }),
    );
    const cell = h.match(
      /<button[^>]*data-day-idx="2"[^>]*data-chip-idx="2"[^>]*>/,
    )?.[0] ?? "";
    expect(cell).toContain("disabled");
    const free = h.match(
      /<button[^>]*data-day-idx="2"[^>]*data-chip-idx="0"[^>]*>/,
    )?.[0] ?? "";
    expect(free).not.toContain("disabled");
  });

  it("marks a fully-booked date chip as unavailable", () => {
    const days14 = Array.from({ length: 14 }, (_, i) => d0 + i * 24 * H);
    const h = renderToStaticMarkup(
      createElement(BookingStep, {
        ...props,
        dayStartsUtcMs: days14,
        nowMs: d0,
        bookings: [
          // day-3 (목 1/8) booked solid open→close
          {
            start: new Date(d0 + 3 * 24 * H + 9 * H).toISOString(),
            end: new Date(d0 + 3 * 24 * H + 12 * H).toISOString(),
            status: "confirmed",
          },
        ],
      }),
    );
    const day3 = h.match(
      /<button[^>]*data-day-idx="3"[^>]*>[\s\S]*?<\/button>/,
    )?.[0] ?? "";
    expect(day3).toContain('data-available="false"');
    const day4 = h.match(
      /<button[^>]*data-day-idx="4"[^>]*>[\s\S]*?<\/button>/,
    )?.[0] ?? "";
    expect(day4).toContain('data-available="true"');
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
            status: "confirmed",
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

  it("bufferMinutes marks the cleaning tail chips taken + shows note", () => {
    const buffered = renderToStaticMarkup(
      createElement(BookingStep, {
        ...props,
        bufferMinutes: 30,
        bookings: [
          {
            start: new Date(d0 + 10 * H).toISOString(),
            end: new Date(d0 + 11 * H).toISOString(),
            status: "confirmed",
          },
        ],
      }),
    );
    expect(buffered).toContain("30분 청소 버퍼가 적용됩니다");
    // booking 10:00–11:00 ± 30min buffer → 09:30 lead-in + 10:00,10:30
    // + 11:00 tail all disabled (symmetric with the server check)
    const chips = buffered.match(/data-chip-idx/g)?.length ?? 0;
    expect(chips).toBeGreaterThan(0);
    const disabled = buffered.match(/disabled/g)?.length ?? 0;
    expect(disabled).toBeGreaterThanOrEqual(4);
  });

  it("buffer lead-in: the chip just before a booking is also taken", () => {
    const h = renderToStaticMarkup(
      createElement(BookingStep, {
        ...props,
        bufferMinutes: 30,
        bookings: [
          {
            start: new Date(d0 + 10 * H).toISOString(),
            end: new Date(d0 + 11 * H).toISOString(),
            status: "confirmed",
          },
        ],
      }),
    );
    const chip = (label: string) =>
      h.match(new RegExp(`<button[^>]*>${label}</button>`))?.[0] ?? "";
    // any booking covering 09:30–10:00 would end at ≥10:00, leaving
    // <30min before the 10:00 booking — so the chip itself is unusable
    expect(chip("09:30")).toContain("disabled");
    // 09:00 stays selectable (a booking can end by 09:30)
    expect(chip("09:00")).not.toContain("disabled");
    // tail chip after the booking
    expect(chip("11:00")).toContain("disabled");
    expect(chip("11:30")).not.toContain("disabled");
  });

  it("keeps package enabled when no overlap", () => {
    const free = renderToStaticMarkup(
      createElement(BookingStep, { ...props, bookings: [] }),
    );
    const dayBtn = free.match(/<button[^>]*>([^<]*Day 패키지[^<]*)<\/button>/);
    expect(dayBtn?.[0]).not.toContain("disabled");
  });

  it("explains why a package is disabled — booking overlap", () => {
    const clashing = renderToStaticMarkup(
      createElement(BookingStep, {
        ...props,
        bookings: [
          {
            start: new Date(d0 + 12 * H).toISOString(),
            end: new Date(d0 + 13 * H).toISOString(),
            status: "confirmed",
          },
        ],
      }),
    );
    const dayBtn = clashing.match(
      /<button[^>]*>([^<]*Day 패키지[^<]*)<\/button>/,
    );
    expect(dayBtn?.[0]).toContain("disabled");
    // inline reason next to the disabled mode button
    expect(clashing).toContain("다른 예약이 있습니다");
    expect(clashing).toContain("다른 날짜");
  });

  it("explains why a package is disabled — start time already passed", () => {
    // KST 11:00 — the 10:00 Day start elapsed; Overnight (19:00) stays open
    const h = renderToStaticMarkup(
      createElement(BookingStep, {
        ...props,
        bookings: [],
        nowMs: d0 + 11 * H,
      }),
    );
    const dayBtn = h.match(/<button[^>]*>([^<]*Day 패키지[^<]*)<\/button>/);
    expect(dayBtn?.[0]).toContain("disabled");
    expect(h).toContain("시작 시간");
    expect(h).toContain("지났습니다");
    const onBtn = h.match(
      /<button[^>]*>([^<]*Overnight 패키지[^<]*)<\/button>/,
    );
    expect(onBtn?.[0]).not.toContain("disabled");
  });

  it("shows no package notice when every package is selectable", () => {
    const free = renderToStaticMarkup(
      createElement(BookingStep, { ...props, bookings: [] }),
    );
    expect(free).not.toContain("다른 예약이 있습니다");
    // actual rendered form is "시작 시간(HH:MM)이 지났습니다"
    expect(free).not.toMatch(/시작 시간\([^)]*\)이 지났습니다/);
  });

  it("explains why Overnight is disabled — booking overlap", () => {
    const h = renderToStaticMarkup(
      createElement(BookingStep, {
        ...props,
        bookings: [
          {
            // KST 20:00–21:00 sits inside Overnight 19:00–익일08:00
            start: new Date(d0 + 20 * H).toISOString(),
            end: new Date(d0 + 21 * H).toISOString(),
            status: "confirmed",
          },
        ],
      }),
    );
    const onBtn = h.match(
      /<button[^>]*>([^<]*Overnight 패키지[^<]*)<\/button>/,
    );
    expect(onBtn?.[0]).toContain("disabled");
    expect(h).toContain("다른 예약이 있습니다");
    // Day (10:00–17:00) is unaffected
    const dayBtn = h.match(/<button[^>]*>([^<]*Day 패키지[^<]*)<\/button>/);
    expect(dayBtn?.[0]).not.toContain("disabled");
  });

  it("explains when the Overnight start has already passed", () => {
    // KST 20:00 — both package starts (10:00, 19:00) have elapsed
    const h = renderToStaticMarkup(
      createElement(BookingStep, {
        ...props,
        bookings: [],
        nowMs: d0 + 20 * H,
      }),
    );
    const onBtn = h.match(
      /<button[^>]*>([^<]*Overnight 패키지[^<]*)<\/button>/,
    );
    expect(onBtn?.[0]).toContain("disabled");
    expect(h).toMatch(/시작 시간\(19:00\)이 지났습니다/);
  });

  it("hides past slots entirely instead of disabling them", () => {
    const noon = d0 + 10.5 * H; // KST 10:30 — 09:00,09:30,10:00 chips elapsed
    const h = renderToStaticMarkup(
      createElement(BookingStep, { ...props, bookings: [], nowMs: noon }),
    );
    expect(h.match(/<button[^>]*>09:00<\/button>/)).toBeNull();
    expect(h.match(/<button[^>]*>09:30<\/button>/)).toBeNull();
    expect(h.match(/<button[^>]*>10:00<\/button>/)).toBeNull();
    // future chips still render
    expect(h).toContain(">10:30<");
    expect(h).toContain(">11:30<");
  });

  it("still renders booked (non-past) chips as disabled", () => {
    const noon = d0 + 9.5 * H; // KST 09:30 — only the 09:00 chip is past
    const h = renderToStaticMarkup(
      createElement(BookingStep, { ...props, nowMs: noon }),
    );
    expect(h.match(/<button[^>]*>09:00<\/button>/)).toBeNull();
    // booking 10:00–11:00 chips render disabled, not hidden
    const ten = h.match(/<button[^>]*>10:00<\/button>/);
    expect(ten?.[0]).toContain("disabled");
  });

  it("shows a notice when every slot today has elapsed", () => {
    const late = d0 + 12 * H; // KST 12:00 — close hour reached
    const h = renderToStaticMarkup(
      createElement(BookingStep, { ...props, bookings: [], nowMs: late }),
    );
    expect(h).toContain("오늘은 예약 가능한 시간이 없습니다");
  });
});
