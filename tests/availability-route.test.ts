import { describe, it, expect } from "vitest";
import postgres from "postgres";
import { GET } from "@/app/api/rooms/[roomId]/availability/route";

process.loadEnvFile?.();

const url = process.env.DATABASE_URL;
const run = url ? describe : describe.skip;

const call = (roomId: string, qs = "") =>
  GET(new Request(`http://t/api/rooms/x/availability${qs}`), {
    params: Promise.resolve({ roomId }),
  });

describe("availability route — input guard", () => {
  it("rejects non-uuid room ids with 404 before touching the DB", async () => {
    const res = await call("not-a-uuid");
    expect(res.status).toBe(404);
  });
});

run("availability route — response shape (DB)", () => {
  it("returns serverNow, horizon dayStarts, bookings, and no-store", async () => {
    const sql = postgres(url!, { prepare: false });
    const [room] = await sql`select id from rooms limit 1`;
    await sql.end();
    expect(room).toBeTruthy();

    const res = await call(room.id);
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const body = await res.json();
    expect(Number.isFinite(Date.parse(body.serverNow))).toBe(true);
    expect(body.dayStarts.length).toBeGreaterThanOrEqual(2);
    expect(body.dayStarts[1] - body.dayStarts[0]).toBe(24 * 3600_000);
    expect(Array.isArray(body.bookings)).toBe(true);
    for (const b of body.bookings) {
      expect(Number.isFinite(Date.parse(b.start))).toBe(true);
      expect(Number.isFinite(Date.parse(b.end))).toBe(true);
      expect(typeof b.status).toBe("string");
    }
  });

  it("honours ?days= to bound the horizon", async () => {
    const sql = postgres(url!, { prepare: false });
    const [room] = await sql`select id from rooms limit 1`;
    await sql.end();

    const res = await call(room.id, "?days=3");
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.dayStarts).toHaveLength(3);
  });

  it("returns an empty booking list for a valid but unknown room", async () => {
    const res = await call("00000000-0000-4000-8000-000000000000");
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.bookings).toEqual([]);
  });
});
