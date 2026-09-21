import { describe, it, expect } from "vitest";
import {
  CELL_MS,
  dragModeForCell,
  clampMove,
  clampResize,
  overlapsAny,
} from "@/lib/drag";

const OPEN = 0;
const CLOSE = 26 * CELL_MS; // 13h window

describe("dragModeForCell", () => {
  const cell = (h: number) => ({ startMs: h * CELL_MS, endMs: (h + 1) * CELL_MS });

  it("single-cell booking always moves (cannot resize)", () => {
    const bk = { startMs: 2 * CELL_MS, endMs: 3 * CELL_MS };
    expect(dragModeForCell(cell(2), bk)).toBe("move");
  });

  it("multi-cell booking: last cell resizes, earlier cells move", () => {
    const bk = { startMs: 2 * CELL_MS, endMs: 5 * CELL_MS };
    expect(dragModeForCell(cell(2), bk)).toBe("move");
    expect(dragModeForCell(cell(3), bk)).toBe("move");
    expect(dragModeForCell(cell(4), bk)).toBe("resize");
  });
});

describe("clampMove", () => {
  const dur = 4 * CELL_MS;

  it("keeps in-range hover as-is", () => {
    expect(clampMove(10 * CELL_MS, dur, OPEN, CLOSE)).toEqual([
      10 * CELL_MS,
      14 * CELL_MS,
    ]);
  });

  it("clamps before open to open", () => {
    expect(clampMove(-5 * CELL_MS, dur, OPEN, CLOSE)).toEqual([OPEN, OPEN + dur]);
  });

  it("clamps past close so end == close", () => {
    expect(clampMove(30 * CELL_MS, dur, OPEN, CLOSE)).toEqual([
      CLOSE - dur,
      CLOSE,
    ]);
  });

  it("returns null when booking longer than the window", () => {
    expect(clampMove(0, 30 * CELL_MS, OPEN, CLOSE)).toBeNull();
  });
});

describe("clampResize", () => {
  const start = 4 * CELL_MS;

  it("extends end to hover+cell", () => {
    expect(clampResize(start, 8 * CELL_MS, CLOSE)).toEqual([start, 9 * CELL_MS]);
  });

  it("never shrinks below one cell", () => {
    expect(clampResize(start, 0, CLOSE)).toEqual([start, start + CELL_MS]);
  });

  it("caps end at close", () => {
    expect(clampResize(start, 100 * CELL_MS, CLOSE)).toEqual([start, CLOSE]);
  });
});

describe("overlapsAny", () => {
  const self = { id: "a", roomId: "r1" };
  const bookings = [
    { id: "b", roomId: "r1", startMs: 10, endMs: 20, status: "confirmed" },
    { id: "c", roomId: "r2", startMs: 10, endMs: 20, status: "confirmed" },
    { id: "d", roomId: "r1", startMs: 10, endMs: 20, status: "cancelled" },
    { id: "a", roomId: "r1", startMs: 0, endMs: 30, status: "confirmed" },
  ];

  it("detects overlap in same room", () => {
    expect(overlapsAny(15, 25, self, bookings)).toBe(true);
  });

  it("ignores other rooms, cancelled, and self", () => {
    expect(overlapsAny(25, 30, self, bookings)).toBe(false);
    expect(overlapsAny(5, 9, self, bookings)).toBe(false);
  });

  it("touching edges do not overlap", () => {
    expect(overlapsAny(20, 30, self, bookings)).toBe(false);
  });
});
