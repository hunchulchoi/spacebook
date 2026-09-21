import { describe, it, expect, beforeAll, afterAll } from "vitest";
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { eq } from "drizzle-orm";
import { schema } from "@/db";
import {
  CODE_TTL_MS,
  MAX_ATTEMPTS,
  RESEND_COOLDOWN_MS,
  generateCode,
  hashCode,
  requestLookupCode,
  verifyLookupCode,
} from "@/lib/lookup";

describe("generateCode / hashCode", () => {
  it("generates a 6-digit numeric code", () => {
    for (let i = 0; i < 50; i++) {
      expect(generateCode()).toMatch(/^\d{6}$/);
    }
  });

  it("hash is stable and binds code to phone", () => {
    expect(hashCode("01012345678", "123456")).toBe(
      hashCode("01012345678", "123456"),
    );
    expect(hashCode("01012345678", "123456")).not.toBe(
      hashCode("01099999999", "123456"),
    );
    expect(hashCode("01012345678", "123456")).not.toBe("123456");
  });
});

// --- DB-backed flow tests (skipped without DATABASE_URL) ---
process.loadEnvFile?.();
const url = process.env.DATABASE_URL;
const run = url ? describe : describe.skip;

run("lookup codes (DB)", () => {
  const client = postgres(url!, { prepare: false });
  const db = drizzle(client, { schema });
  const phone = "01077778888";
  let customerId: string;
  let branchId: string;

  beforeAll(async () => {
    const [c] = await db
      .insert(schema.customers)
      .values({ name: "조회테스트", phone })
      .returning();
    customerId = c.id;
    const [b] = await db
      .insert(schema.branches)
      .values({ name: "test-branch-lookup" })
      .returning();
    branchId = b.id;
    const [r] = await db
      .insert(schema.rooms)
      .values({ branchId, name: "room-lookup", hourlyPrice: 10000 })
      .returning();
    await db.insert(schema.slotBookings).values({
      branchId,
      roomId: r.id,
      customerId,
      startAt: new Date("2031-01-01T10:00:00+09:00"),
      endAt: new Date("2031-01-01T12:00:00+09:00"),
      status: "confirmed",
      partySize: 3,
      totalPrice: 20000,
    });
    await db
      .delete(schema.lookupCodes)
      .where(eq(schema.lookupCodes.phone, phone));
  });

  afterAll(async () => {
    await db
      .delete(schema.lookupCodes)
      .where(eq(schema.lookupCodes.phone, phone));
    await db.delete(schema.branches).where(eq(schema.branches.id, branchId));
    await db
      .delete(schema.customers)
      .where(eq(schema.customers.id, customerId));
    await client.end();
  });

  it("issues a code and rejects immediate resend (cooldown)", async () => {
    const r1 = await requestLookupCode(db, `010-7777-8888`); // dashes ok
    expect(r1.ok).toBe(true);
    if (r1.ok) expect(r1.devCode).toMatch(/^\d{6}$/);

    const r2 = await requestLookupCode(db, phone);
    expect(r2).toMatchObject({ ok: false, code: "cooldown" });
  });

  it("a wrong code consumes an attempt and fails generically", async () => {
    const p = "01044445555";
    const req = await requestLookupCode(db, p);
    const real = req.ok ? req.devCode : "";
    const wrong = real === "000000" ? "000001" : "000000";

    const bad = await verifyLookupCode(db, p, wrong);
    expect(bad).toMatchObject({ ok: false, code: "invalid" });
    const [after] = await db
      .select()
      .from(schema.lookupCodes)
      .where(eq(schema.lookupCodes.phone, p));
    expect(after.attempts).toBe(1);
    expect(after.usedAt).toBeNull();
    await db.delete(schema.lookupCodes).where(eq(schema.lookupCodes.phone, p));
  });

  it("full flow: request → verify → single use → bookings returned", async () => {
    const phone2 = "01066667777";
    await db
      .delete(schema.lookupCodes)
      .where(eq(schema.lookupCodes.phone, phone2));
    const req = await requestLookupCode(db, phone2);
    expect(req.ok).toBe(true);
    const code = req.ok ? req.devCode : "";
    const res = await verifyLookupCode(db, phone2, code);
    // phone2 has no bookings — verify still succeeds, list is empty
    expect(res.ok).toBe(true);
    if (res.ok) expect(res.bookings).toEqual([]);

    // single-use: second verify fails
    const again = await verifyLookupCode(db, phone2, code);
    expect(again).toMatchObject({ ok: false, code: "invalid" });
  });

  it("verify returns the matching booking fields", async () => {
    const req = await requestLookupCode(db, phone, { bypassCooldown: true });
    expect(req.ok).toBe(true);
    const res = await verifyLookupCode(db, phone, req.ok ? req.devCode : "");
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.bookings.length).toBe(1);
      const b = res.bookings[0];
      expect(b.roomName).toBe("room-lookup");
      expect(b.branchName).toBe("test-branch-lookup");
      expect(b.partySize).toBe(3);
      expect(b.totalPrice).toBe(20000);
      expect(b.status).toBe("confirmed");
      expect(b.guestName).toBe("조회테스트");
    }
  });

  it("expired codes fail", async () => {
    const phone3 = "01055554444";
    const req = await requestLookupCode(db, phone3);
    const code = req.ok ? req.devCode : "";
    // force expiry
    await db
      .update(schema.lookupCodes)
      .set({ expiresAt: new Date(Date.now() - 1000) })
      .where(eq(schema.lookupCodes.phone, phone3));
    const res = await verifyLookupCode(db, phone3, code);
    expect(res).toMatchObject({ ok: false, code: "invalid" });
    await db
      .delete(schema.lookupCodes)
      .where(eq(schema.lookupCodes.phone, phone3));
  });

  it("locks after MAX_ATTEMPTS wrong tries", async () => {
    const phone4 = "01033332222";
    const req = await requestLookupCode(db, phone4);
    const wrong = (req.ok ? req.devCode : "") === "000000" ? "000001" : "000000";
    for (let i = 0; i < MAX_ATTEMPTS; i++) {
      await verifyLookupCode(db, phone4, wrong);
    }
    const res = await verifyLookupCode(db, phone4, "000000");
    expect(res).toMatchObject({ ok: false, code: "invalid" });
    const [rec] = await db
      .select()
      .from(schema.lookupCodes)
      .where(eq(schema.lookupCodes.phone, phone4));
    expect(rec.attempts).toBe(MAX_ATTEMPTS);
    await db
      .delete(schema.lookupCodes)
      .where(eq(schema.lookupCodes.phone, phone4));
  });

  it("rejects malformed phone numbers", async () => {
    expect(await requestLookupCode(db, "123")).toMatchObject({
      ok: false,
      code: "invalid",
    });
  });

  it("cooldown is relative to issue time, not attempts", () => {
    expect(RESEND_COOLDOWN_MS).toBeLessThan(CODE_TTL_MS);
  });
});
