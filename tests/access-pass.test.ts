import { describe, it, expect, beforeAll, afterAll } from "vitest";
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { eq } from "drizzle-orm";
import { randomUUID } from "crypto";
import * as schema from "@/db/schema";
import {
  derivePin,
  maskPin,
  sendAlimtalkMock,
  ensureAccessPass,
  deliverDuePass,
  resendAccessPass,
  verifyAccessPin,
  ACCESS_LEAD_MS,
  RESEND_COOLDOWN_MS,
  MOCK_FAIL_SUFFIX,
} from "@/lib/access-pass";
import { createBooking } from "@/lib/create-booking";

process.loadEnvFile?.();

const url = process.env.DATABASE_URL;
const run = url ? describe : describe.skip;

describe("derivePin", () => {
  it("returns a deterministic 4-digit PIN", () => {
    const id = randomUUID();
    const a = derivePin(id);
    expect(a).toMatch(/^\d{4}$/);
    expect(derivePin(id)).toBe(a);
  });

  it("is bound to the booking id", () => {
    // generate ids until two distinct pins — deterministic, no flake
    const ids: string[] = [];
    for (let i = 0; i < 50 && ids.length < 2; i++) {
      const id = randomUUID();
      if (!ids.some((p) => derivePin(p) === derivePin(id))) ids.push(id);
    }
    expect(ids.length).toBe(2);
    expect(derivePin(ids[0])).not.toBe(derivePin(ids[1]));
  });
});

describe("sendAlimtalkMock", () => {
  const at = new Date("2031-03-01T10:00:00+09:00");

  it("message contains room, window and PIN", () => {
    const res = sendAlimtalkMock({
      phone: "01055550001",
      pin: "4821",
      roomName: "회의실1",
      startAt: at,
      endAt: new Date(at.getTime() + 2 * 3600_000),
    });
    expect(res.ok).toBe(true);
    expect(res.message).toContain("회의실1");
    expect(res.message).toContain("4821");
  });

  it(`fails deterministically when the phone ends with ${MOCK_FAIL_SUFFIX}`, () => {
    const res = sendAlimtalkMock({
      phone: `010${MOCK_FAIL_SUFFIX}`,
      pin: "4821",
      roomName: "회의실1",
      startAt: at,
      endAt: at,
    });
    expect(res.ok).toBe(false);
  });

  it("maskPin never exposes digits", () => {
    const masked = maskPin("4821");
    expect(masked).not.toContain("4821");
    expect(masked).not.toMatch(/\d/);
  });
});

run("access pass (DB)", () => {
  const client = postgres(url!, { prepare: false });
  const db = drizzle(client, { schema });

  let branchId: string;
  let roomId: string;

  let seq = 0;
  const input = (over: Record<string, unknown> = {}) => {
    const day = String(1 + seq++).padStart(2, "0");
    return {
    roomId,
    startAt: `2031-04-${day}T10:00:00+09:00`,
    endAt: `2031-04-${day}T12:00:00+09:00`,
    partySize: 2,
    name: "패스테스트",
    phone: "010-5555-7777",
    idempotencyKey: randomUUID(),
    ...over,
    };
  };

  const getTimes = (bookingId: string) =>
    db
      .select({
        startAt: schema.slotBookings.startAt,
        endAt: schema.slotBookings.endAt,
      })
      .from(schema.slotBookings)
      .where(eq(schema.slotBookings.id, bookingId))
      .limit(1)
      .then((r) => r[0]);

  const getPass = (bookingId: string) =>
    db
      .select()
      .from(schema.accessPasses)
      .where(eq(schema.accessPasses.bookingId, bookingId))
      .limit(1)
      .then((r) => r[0]);

  beforeAll(async () => {
    const [b] = await db
      .insert(schema.branches)
      .values({ name: "test-branch-pass" })
      .returning();
    branchId = b.id;
    const [r] = await db
      .insert(schema.rooms)
      .values({ branchId, name: "room-pass", capacity: 4, hourlyPrice: 10000 })
      .returning();
    roomId = r.id;
  });

  afterAll(async () => {
    await db.delete(schema.branches).where(eq(schema.branches.id, branchId));
    await client.end();
  });

  it("createBooking schedules a pass at start − 30min", async () => {
    const res = await createBooking(db, input());
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    const { startAt } = await getTimes(res.bookingId);
    const pass = await getPass(res.bookingId);
    expect(pass.status).toBe("pending");
    expect(pass.scheduledAt.getTime()).toBe(
      startAt.getTime() - ACCESS_LEAD_MS,
    );
  });

  it("ensureAccessPass is idempotent", async () => {
    const res = await createBooking(db, input({ idempotencyKey: randomUUID() }));
    if (!res.ok) throw new Error("setup failed");
    const { startAt } = await getTimes(res.bookingId);
    await ensureAccessPass(db, { id: res.bookingId, startAt });
    const rows = await db
      .select()
      .from(schema.accessPasses)
      .where(eq(schema.accessPasses.bookingId, res.bookingId));
    expect(rows.length).toBe(1);
  });

  it("delivers only when due", async () => {
    const res = await createBooking(db, input({ idempotencyKey: randomUUID() }));
    if (!res.ok) throw new Error("setup failed");
    const { startAt } = await getTimes(res.bookingId);
    const scheduled = startAt.getTime() - ACCESS_LEAD_MS;

    const early = await deliverDuePass(
      db,
      res.bookingId,
      new Date(scheduled - 60_000),
    );
    expect(early).toEqual({ ok: true, status: "pending" });

    const due = await deliverDuePass(db, res.bookingId, new Date(scheduled));
    expect(due).toEqual({ ok: true, status: "sent" });
    expect((await getPass(res.bookingId)).sentAt).not.toBeNull();
  });

  it("mock failure marks the pass failed", async () => {
    const res = await createBooking(
      db,
      input({ idempotencyKey: randomUUID(), phone: `010-1234-${MOCK_FAIL_SUFFIX}` }),
    );
    if (!res.ok) throw new Error("setup failed");
    const { startAt } = await getTimes(res.bookingId);
    const due = await deliverDuePass(
      db,
      res.bookingId,
      new Date(startAt.getTime() - ACCESS_LEAD_MS),
    );
    expect(due).toEqual({ ok: true, status: "failed" });
  });

  it("resend enforces cooldown then retries with audit", async () => {
    const res = await createBooking(
      db,
      input({ idempotencyKey: randomUUID(), phone: `010-1234-${MOCK_FAIL_SUFFIX}` }),
    );
    if (!res.ok) throw new Error("setup failed");
    const { startAt } = await getTimes(res.bookingId);
    const t0 = new Date(startAt.getTime() - ACCESS_LEAD_MS);
    await deliverDuePass(db, res.bookingId, t0);

    const blocked = await resendAccessPass(
      db,
      res.bookingId,
      "test",
      new Date(t0.getTime() + 10_000),
    );
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) {
      expect(blocked.code).toBe("cooldown");
      expect(blocked.retryAfterSec).toBeGreaterThan(0);
    }

    // 재발송도 mock 실패 전화번호이므로 failed — 쿨다운과 감사만 검증
    const ok = await resendAccessPass(
      db,
      res.bookingId,
      "test",
      new Date(t0.getTime() + RESEND_COOLDOWN_MS + 1_000),
    );
    expect(ok).toEqual({ ok: true, status: "failed" });
    const pass = await getPass(res.bookingId);
    expect(pass.resendCount).toBe(1);
    expect(pass.updatedBy).toBe("test");
  });

  it("verifyAccessPin honours the window and binds to the booking", async () => {
    const res = await createBooking(db, input({ idempotencyKey: randomUUID() }));
    if (!res.ok) throw new Error("setup failed");
    const pin = derivePin(res.bookingId);
    const { startAt: start, endAt: end } = await getTimes(res.bookingId);
    // deliver so the pass is 'sent' — undelivered PINs never verify
    await deliverDuePass(
      db,
      res.bookingId,
      new Date(start.getTime() - ACCESS_LEAD_MS),
    );

    // before the window (scheduledAt = start − 30min)
    expect(
      await verifyAccessPin(
        db,
        res.bookingId,
        pin,
        new Date(start.getTime() - 31 * 60_000),
      ),
    ).toEqual({ ok: false, code: "not_due" });

    // inside the window
    expect(
      await verifyAccessPin(
        db,
        res.bookingId,
        pin,
        new Date(start.getTime() - 10 * 60_000),
      ),
    ).toEqual({ ok: true });
    expect(await verifyAccessPin(db, res.bookingId, pin, end)).toEqual({
      ok: true,
    });

    // after the window
    expect(
      await verifyAccessPin(
        db,
        res.bookingId,
        pin,
        new Date(end.getTime() + 60_000),
      ),
    ).toEqual({ ok: false, code: "expired" });

    // wrong pin / another booking's pin / malformed
    const inWindow = new Date(start.getTime() - 10 * 60_000);
    const wrong = pin === "0000" ? "0001" : "0000";
    expect(await verifyAccessPin(db, res.bookingId, wrong, inWindow)).toEqual({
      ok: false,
      code: "invalid",
    });
    expect(
      await verifyAccessPin(db, res.bookingId, "12345", inWindow),
    ).toEqual({ ok: false, code: "invalid" });

    // a pin derived for a different booking must not work here
    let other = randomUUID();
    while (derivePin(other) === pin) other = randomUUID();
    expect(
      await verifyAccessPin(db, res.bookingId, derivePin(other), inWindow),
    ).toEqual({ ok: false, code: "invalid" });
  });

  it("rejects the PIN for cancelled bookings and unsent passes", async () => {
    const res = await createBooking(db, input({ idempotencyKey: randomUUID() }));
    if (!res.ok) throw new Error("setup failed");
    const pin = derivePin(res.bookingId);
    const { startAt } = await getTimes(res.bookingId);
    const inWindow = new Date(startAt.getTime() - 10 * 60_000);

    // pending (undelivered) pass → invalid even inside the window
    expect(
      await verifyAccessPin(db, res.bookingId, pin, inWindow),
    ).toEqual({ ok: false, code: "invalid" });

    await deliverDuePass(db, res.bookingId, inWindow);
    expect(
      await verifyAccessPin(db, res.bookingId, pin, inWindow),
    ).toEqual({ ok: true });

    // cancelled booking → PIN dead even inside the window
    await db
      .update(schema.slotBookings)
      .set({ status: "cancelled" })
      .where(eq(schema.slotBookings.id, res.bookingId));
    expect(
      await verifyAccessPin(db, res.bookingId, pin, inWindow),
    ).toEqual({ ok: false, code: "invalid" });
  });

  it("does not deliver or resend after the booking window", async () => {
    const res = await createBooking(db, input({ idempotencyKey: randomUUID() }));
    if (!res.ok) throw new Error("setup failed");
    const { endAt } = await getTimes(res.bookingId);
    const after = new Date(endAt.getTime() + 60_000);

    const late = await deliverDuePass(db, res.bookingId, after);
    expect(late).toEqual({ ok: true, status: "pending" });
    expect((await getPass(res.bookingId)).status).toBe("pending");

    const resend = await resendAccessPass(db, res.bookingId, "test", after);
    expect(resend).toEqual({ ok: false, code: "expired" });
  });

  it("moveBooking reschedules the pass and resets sent state", async () => {
    const res = await createBooking(db, input({ idempotencyKey: randomUUID() }));
    if (!res.ok) throw new Error("setup failed");
    const { startAt } = await getTimes(res.bookingId);
    await deliverDuePass(
      db,
      res.bookingId,
      new Date(startAt.getTime() - ACCESS_LEAD_MS),
    );
    expect((await getPass(res.bookingId)).status).toBe("sent");

    const { moveBooking } = await import("@/lib/move-booking");
    const newStart = new Date(startAt.getTime() + 4 * 3600_000);
    const newEnd = new Date(startAt.getTime() + 6 * 3600_000);
    const moved = await moveBooking(db, {
      bookingId: res.bookingId,
      startAt: newStart,
      endAt: newEnd,
      actor: "test",
    });
    expect(moved.ok).toBe(true);
    const pass = await getPass(res.bookingId);
    expect(pass.status).toBe("pending");
    expect(pass.sentAt).toBeNull();
    expect(pass.scheduledAt.getTime()).toBe(
      newStart.getTime() - ACCESS_LEAD_MS,
    );
  });

  it("verifyAccessPin returns no_pass for a booking without one", async () => {
    expect(
      await verifyAccessPin(db, randomUUID(), "1234", new Date()),
    ).toEqual({ ok: false, code: "no_pass" });
  });
});
