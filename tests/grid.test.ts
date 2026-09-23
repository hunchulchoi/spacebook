import { describe, it, expect } from "vitest";
import { buildDayGrid, cellStatus, type GridBooking } from "@/lib/grid";

const H = 3600_000;
// UTC ms of KST midnight 2030-06-01 (= May 31 15:00Z)
const day0 = Date.UTC(2030, 4, 31, 15);

const roomA = { id: "room-a", name: "A룸", capacity: 4 };
const roomB = { id: "room-b", name: "B룸", capacity: 8 };

const bk = (
  roomId: string,
  sH: number,
  eH: number,
  status: GridBooking["status"] = "confirmed",
): GridBooking => ({
  id: `bk-${status}-${sH}`,
  roomId,
  start: new Date(day0 + sH * H),
  end: new Date(day0 + eH * H),
  status,
  partySize: 2,
  totalPrice: 0,
});

describe("cellStatus", () => {
  it("available when no overlap", () => {
    const c = cellStatus(day0 + 9 * H, day0 + 10 * H, [bk("room-a", 10, 11)]);
    expect(c.status).toBe("available");
    expect(c.booking).toBeUndefined();
  });

  it("returns booking on overlap", () => {
    const b = bk("room-a", 10, 12);
    const c = cellStatus(day0 + 10 * H, day0 + 11 * H, [b]);
    expect(c.status).toBe("confirmed");
    expect(c.booking?.id).toBe(b.id);
  });

  it("adjacent bookings do not overlap the cell", () => {
    const c = cellStatus(day0 + 12 * H, day0 + 13 * H, [bk("room-a", 10, 12)]);
    expect(c.status).toBe("available");
  });

  it("in_use wins over confirmed when both overlap", () => {
    const c = cellStatus(day0 + 10 * H, day0 + 11 * H, [
      bk("room-a", 10, 12, "confirmed"),
      bk("room-a", 10, 11, "in_use"),
    ]);
    expect(c.status).toBe("in_use");
  });

  it("blocked outranks confirmed; cancelled is ignored", () => {
    const c = cellStatus(day0 + 10 * H, day0 + 11 * H, [
      bk("room-a", 10, 12, "confirmed"),
      bk("room-a", 10, 11, "blocked"),
      bk("room-a", 10, 11, "cancelled"),
    ]);
    expect(c.status).toBe("blocked");
  });
});

describe("buildDayGrid", () => {
  const rooms = [roomA, roomB];

  it("rows = rooms, cells = open..close hours", () => {
    const grid = buildDayGrid({
      rooms,
      bookings: [],
      openHour: 9,
      closeHour: 22,
      dayStartUtcMs: day0,
    });
    expect(grid).toHaveLength(2);
    expect(grid[0].cells).toHaveLength(13);
    expect(grid[0].cells.every((c) => c.status === "available")).toBe(true);
  });

  it("marks booked cells only for the booking's room", () => {
    const grid = buildDayGrid({
      rooms,
      bookings: [bk("room-a", 10, 12)],
      openHour: 9,
      closeHour: 12,
      dayStartUtcMs: day0,
    });
    const a = grid[0];
    expect(a.cells[0].status).toBe("available"); // 09
    expect(a.cells[1].status).toBe("confirmed"); // 10
    expect(a.cells[2].status).toBe("confirmed"); // 11
    expect(grid[1].cells.every((c) => c.status === "available")).toBe(true);
  });

  it("overnight tail (end past closeHour) still fills through close", () => {
    const grid = buildDayGrid({
      rooms,
      bookings: [bk("room-b", 19, 32, "confirmed")], // 19:00→next 08:00
      openHour: 9,
      closeHour: 22,
      dayStartUtcMs: day0,
    });
    const b = grid[1];
    expect(b.cells[10].status).toBe("confirmed"); // 19:00
    expect(b.cells[12].status).toBe("confirmed"); // 21:00
  });

  it("overnight head (started yesterday, ends this morning) fills early cells", () => {
    const grid = buildDayGrid({
      rooms,
      // yesterday 19:00 → today 08:00 (day0-5h .. day0+8h)
      bookings: [bk("room-a", -5, 8, "confirmed")],
      openHour: 9,
      closeHour: 22,
      dayStartUtcMs: day0,
    });
    // ends before open → all cells available
    expect(grid[0].cells.every((c) => c.status === "available")).toBe(true);
  });

  it("overnight head overlapping open hours marks early cells", () => {
    const grid = buildDayGrid({
      rooms,
      // yesterday 22:00 → today 10:30
      bookings: [bk("room-a", -2, 10.5, "confirmed")],
      openHour: 9,
      closeHour: 12,
      dayStartUtcMs: day0,
    });
    expect(grid[0].cells[0].status).toBe("confirmed"); // 09:00
    expect(grid[0].cells[1].status).toBe("confirmed"); // 10:00
    expect(grid[0].cells[2].status).toBe("available"); // 11:00
  });

  it("blocked cells render as blocked", () => {
    const grid = buildDayGrid({
      rooms,
      bookings: [bk("room-a", 14, 15, "blocked")],
      openHour: 9,
      closeHour: 22,
      dayStartUtcMs: day0,
    });
    expect(grid[0].cells[5].status).toBe("blocked");
  });

  it("bufferMinutes marks the cleaning tail after a booking", () => {
    const grid = buildDayGrid({
      rooms: [{ ...roomA, bufferMinutes: 30 }],
      bookings: [bk("room-a", 10, 11)], // 10:00–11:00 + 30min buffer
      openHour: 9,
      closeHour: 14,
      dayStartUtcMs: day0,
      stepMin: 30,
    });
    const a = grid[0];
    expect(a.cells[2].status).toBe("confirmed"); // 10:00
    expect(a.cells[4].status).toBe("buffer"); // 11:00–11:30
    expect(a.cells[5].status).toBe("available"); // 11:30
  });

  it("blocked rows do not get a buffer tail", () => {
    const grid = buildDayGrid({
      rooms: [{ ...roomA, bufferMinutes: 30 }],
      bookings: [bk("room-a", 10, 11, "blocked")],
      openHour: 9,
      closeHour: 14,
      dayStartUtcMs: day0,
      stepMin: 30,
    });
    expect(grid[0].cells[4].status).toBe("available"); // 11:00
  });
});

describe("per-room hours (전체지점 view)", () => {
  it("marks cells fully outside a room's own hours as closed", () => {
    const grid = buildDayGrid({
      rooms: [{ ...roomA, openHour: 10, closeHour: 20 }],
      bookings: [],
      openHour: 9,
      closeHour: 22,
      dayStartUtcMs: day0,
    });
    const a = grid[0];
    expect(a.cells[0].status).toBe("closed"); // 09:00 — room opens 10
    expect(a.cells[1].status).toBe("available"); // 10:00
    expect(a.cells[10].status).toBe("available"); // 19:00–20:00
    expect(a.cells[11].status).toBe("closed"); // 20:00 — room closed at 20
  });

  it("bookings still render when they extend past the room's close hour", () => {
    const grid = buildDayGrid({
      rooms: [{ ...roomA, openHour: 10, closeHour: 20 }],
      bookings: [bk("room-a", 19, 22)],
      openHour: 9,
      closeHour: 22,
      dayStartUtcMs: day0,
    });
    expect(grid[0].cells[12].status).toBe("confirmed"); // 21:00 booking wins over closed
  });

  it("rooms without per-room hours use the grid-wide hours", () => {
    const grid = buildDayGrid({
      rooms: [roomB],
      bookings: [],
      openHour: 9,
      closeHour: 11,
      dayStartUtcMs: day0,
    });
    expect(grid[0].cells.every((c) => c.status === "available")).toBe(true);
  });
});
