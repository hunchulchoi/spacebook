import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { testPg } from "./testdb";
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
  // own fixture — the isolated test schema has no seed data (#54)
  let roomId = "";
  beforeAll(async () => {
    const sql = testPg(url!);
    const [b] = await sql`
      insert into branches (name) values ('가용검증점') returning id`;
    const [r] = await sql`
      insert into rooms (branch_id, name, capacity, hourly_price)
      values (${b.id}, '가용검증룸', 4, 10000) returning id`;
    roomId = r.id;
    await sql.end();
  });
  afterAll(async () => {
    const sql = testPg(url!);
    await sql`delete from rooms where id = ${roomId}`;
    await sql`delete from branches where name = '가용검증점'`;
    await sql.end();
  });

  it("returns serverNow, horizon dayStarts, bookings, and no-store", async () => {
    const res = await call(roomId);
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
    const res = await call(roomId, "?days=3");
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
