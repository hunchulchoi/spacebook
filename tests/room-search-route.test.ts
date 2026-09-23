import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { eq } from "drizzle-orm";
import { createDb, schema } from "@/db";
import { GET } from "@/app/api/rooms/search/route";

process.loadEnvFile?.();

const url = process.env.DATABASE_URL;
const run = url ? describe : describe.skip;

const call = (qs: string) =>
  GET(new Request(`http://t/api/rooms/search${qs}`));

const H = 3600_000;
// a fixed future KST date so the fixture never collides with "today"
const DATE = "2030-06-15";
const day0 = Date.parse(`${DATE}T00:00:00+09:00`);

run("GET /api/rooms/search (DB)", () => {
  const db = createDb();
  let branchId = "";
  let danceId = "";
  let vocalId = "";
  let bookedId = "";

  beforeAll(async () => {
    const [b] = await db
      .insert(schema.branches)
      .values({
        name: "검색검증점",
        address: "서울 강남구 테스트로 1",
        openHour: 9,
        closeHour: 22,
      })
      .returning({ id: schema.branches.id });
    branchId = b.id;

    const rooms = await db
      .insert(schema.rooms)
      .values([
        {
          branchId,
          name: "검증댄스룸",
          type: "dance",
          capacity: 8,
          hourlyPrice: 18000,
        },
        {
          branchId,
          name: "검증보컬룸",
          type: "vocal",
          capacity: 3,
          hourlyPrice: 12000,
        },
        {
          branchId,
          name: "검증마감룸",
          type: "dance",
          capacity: 6,
          hourlyPrice: 15000,
        },
      ])
      .returning({ id: schema.rooms.id });
    [danceId, vocalId, bookedId] = rooms.map((r) => r.id);

    // bookedId is booked solid 09:00–22:00 on DATE → available=false
    await db.insert(schema.slotBookings).values({
      branchId,
      roomId: bookedId,
      startAt: new Date(day0 + 9 * H),
      endAt: new Date(day0 + 22 * H),
      status: "confirmed",
    });
  });

  afterAll(async () => {
    if (branchId)
      await db.delete(schema.branches).where(eq(schema.branches.id, branchId));
  });

  interface Row {
    id: string;
    name: string;
    branchName: string;
    branchSlug: string;
    type: string;
    capacity: number;
    available: boolean;
  }
  const rows = async (qs: string): Promise<Row[]> => {
    const res = await call(qs);
    expect(res.status).toBe(200);
    return (await res.json()).rooms;
  };

  it("returns rooms across branches with slug + availability for the date", async () => {
    const found = await rows(`?date=${DATE}`);
    const mine = found.filter((r) => r.branchName === "검색검증점");
    expect(mine.map((r) => r.id).sort()).toEqual(
      [danceId, vocalId, bookedId].sort(),
    );
    expect(mine[0].branchSlug).toBe("검색검증");
    expect(mine.find((r) => r.id === bookedId)?.available).toBe(false);
    expect(mine.find((r) => r.id === danceId)?.available).toBe(true);
  });

  it("filters by room type", async () => {
    const found = await rows(`?type=dance&date=${DATE}`);
    const ids = found.map((r) => r.id);
    expect(ids).toContain(danceId);
    expect(ids).not.toContain(vocalId);
  });

  it("filters by party size (min capacity) and name query", async () => {
    const byParty = await rows(`?party=4&date=${DATE}`);
    expect(byParty.map((r) => r.id)).not.toContain(vocalId);
    expect(byParty.map((r) => r.id)).toContain(danceId);

    const byQ = await rows(`?q=${encodeURIComponent("검증보컬")}&date=${DATE}`);
    expect(byQ.map((r) => r.id)).toEqual([vocalId]);
  });

  it("rejects a malformed date with 400", async () => {
    const res = await call("?date=15-06-2030");
    expect(res.status).toBe(400);
  });
});
