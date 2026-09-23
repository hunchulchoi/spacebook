import { describe, it, expect } from "vitest";
import {
  ROOM_TYPES,
  roomTypeLabel,
  parseKstDayStartMs,
  roomDayWindowMs,
  hasFreeRunMs,
  roomMatchesFilters,
  formatDateInput,
} from "@/lib/room-search";

const H = 3600_000;
const day0 = Date.parse("2026-10-05T00:00:00+09:00"); // KST midnight

describe("roomTypeLabel", () => {
  it("maps discipline keys to Korean labels", () => {
    expect(roomTypeLabel("dance")).toBe("댄스");
    expect(roomTypeLabel("acting")).toBe("연기");
    expect(roomTypeLabel("musical")).toBe("뮤지컬");
    expect(roomTypeLabel("vocal")).toBe("보컬");
    expect(roomTypeLabel("instrument")).toBe("악기");
    expect(roomTypeLabel("etc")).toBe("기타");
    expect(roomTypeLabel("nonsense")).toBe("기타");
  });

  it("exposes the known type keys for the filter select", () => {
    expect(ROOM_TYPES).toContain("dance");
    expect(ROOM_TYPES).toContain("instrument");
  });
});

describe("parseKstDayStartMs", () => {
  it("parses YYYY-MM-DD as the KST-day start", () => {
    expect(parseKstDayStartMs("2026-10-05")).toBe(day0);
  });

  it("rejects malformed or impossible dates", () => {
    expect(parseKstDayStartMs("05-10-2026")).toBeNull();
    expect(parseKstDayStartMs("2026-13-01")).toBeNull();
    expect(parseKstDayStartMs("2026-02-30")).toBeNull();
    expect(parseKstDayStartMs("")).toBeNull();
  });
});

describe("formatDateInput", () => {
  it("auto-inserts dashes while typing digits", () => {
    expect(formatDateInput("20300615")).toBe("2030-06-15");
    expect(formatDateInput("2030")).toBe("2030");
    expect(formatDateInput("203006")).toBe("2030-06");
    expect(formatDateInput("2030061")).toBe("2030-06-1");
  });

  it("strips non-digits and caps at 8 digits", () => {
    expect(formatDateInput("2030/06/15")).toBe("2030-06-15");
    expect(formatDateInput("20300615999")).toBe("2030-06-15");
    expect(formatDateInput("abc")).toBe("");
  });
});

describe("roomDayWindowMs", () => {
  it("builds the open..close window on the KST day", () => {
    expect(roomDayWindowMs(day0, 9, 22)).toEqual({
      from: day0 + 9 * H,
      to: day0 + 22 * H,
    });
  });

  it("treats close <= open as next-day (24h venues)", () => {
    expect(roomDayWindowMs(day0, 9, 8)).toEqual({
      from: day0 + 9 * H,
      to: day0 + 32 * H,
    });
  });
});

describe("hasFreeRunMs", () => {
  const win = roomDayWindowMs(day0, 9, 22); // 13h window

  it("is free with no bookings", () => {
    expect(hasFreeRunMs(win, [], 0)).toBe(true);
  });

  it("is not free when bookings leave no 2h run", () => {
    // 09:00–20:00 booked solid → only 2h remains... make it airtight:
    const bookings = [
      { start: day0 + 9 * H, end: day0 + 20 * H, status: "confirmed" },
      { start: day0 + 20.5 * H, end: day0 + 22 * H, status: "confirmed" },
    ];
    expect(hasFreeRunMs(win, bookings, 0)).toBe(false);
  });

  it("is free when a ≥2h gap remains", () => {
    const bookings = [
      { start: day0 + 9 * H, end: day0 + 19.5 * H, status: "confirmed" },
    ];
    // 19:30–22:00 = 2.5h free
    expect(hasFreeRunMs(win, bookings, 0)).toBe(true);
  });

  it("applies the cleaning buffer around real bookings", () => {
    const bookings = [
      { start: day0 + 9 * H, end: day0 + 20 * H, status: "confirmed" },
    ];
    // 20:00–22:00 = 2h free but the 30min buffer eats it to 1.5h
    expect(hasFreeRunMs(win, bookings, 30)).toBe(false);
    expect(hasFreeRunMs(win, bookings, 0)).toBe(true);
  });

  it("ignores cancelled bookings and does not buffer blocks", () => {
    const bookings = [
      { start: day0 + 9 * H, end: day0 + 19 * H, status: "cancelled" },
      { start: day0 + 9 * H, end: day0 + 19 * H, status: "blocked" },
    ];
    // cancelled ignored; block holds 9–19 with no buffer → 3h free
    expect(hasFreeRunMs(win, bookings, 30)).toBe(true);
  });
});

describe("roomMatchesFilters", () => {
  const room = { name: "댄스 연습실", type: "dance", capacity: 8 };

  it("matches on empty filters", () => {
    expect(roomMatchesFilters(room, {})).toBe(true);
  });

  it("filters by name substring and room type", () => {
    expect(roomMatchesFilters(room, { q: "댄스" })).toBe(true);
    expect(roomMatchesFilters(room, { q: "보컬" })).toBe(false);
    expect(roomMatchesFilters(room, { type: "dance" })).toBe(true);
    expect(roomMatchesFilters(room, { type: "vocal" })).toBe(false);
  });

  it("filters by minimum capacity (party size)", () => {
    expect(roomMatchesFilters(room, { minCapacity: 8 })).toBe(true);
    expect(roomMatchesFilters(room, { minCapacity: 9 })).toBe(false);
  });
});
