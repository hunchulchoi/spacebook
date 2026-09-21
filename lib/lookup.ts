import { createHmac, randomInt, timingSafeEqual } from "node:crypto";
import { and, desc, eq, gt, isNull, lt, sql } from "drizzle-orm";
import { schema, type Db } from "@/db";
import { normalizePhone } from "@/lib/checkout";
import { deliverDuePass } from "@/lib/access-pass";

export const CODE_TTL_MS = 5 * 60 * 1000;
export const RESEND_COOLDOWN_MS = 60 * 1000;
export const MAX_ATTEMPTS = 5;

const PHONE_RE = /^01[0-9]\d{7,8}$/;

export function generateCode(): string {
  return String(randomInt(0, 1_000_000)).padStart(6, "0");
}

/**
 * HMAC with a server secret — a six-digit code has only 1M values, so a
 * plain SHA-256 next to the phone would be brute-forceable offline if
 * the table leaked. Configure LOOKUP_CODE_SECRET in production.
 */
export function hashCode(phone: string, code: string): string {
  const secret = process.env.LOOKUP_CODE_SECRET;
  if (!secret) {
    if (process.env.NODE_ENV === "production") {
      throw new Error("LOOKUP_CODE_SECRET is not set");
    }
    return createHmac("sha256", "spacebook-lookup-dev-secret")
      .update(`${phone}:${code}`)
      .digest("hex");
  }
  return createHmac("sha256", secret).update(`${phone}:${code}`).digest("hex");
}

export type RequestCodeResult =
  | { ok: true; devCode: string }
  | { ok: false; code: "invalid" | "cooldown"; retryAfterSec?: number };

/**
 * Issues a 6-digit lookup code for `phone`. Mock SMS delivery — the
 * caller decides whether to surface `devCode` (development only).
 * Always succeeds for well-formed phones, even with no bookings —
 * anti-enumeration: the response reveals nothing about accounts.
 */
export async function requestLookupCode(
  db: Db,
  rawPhone: string,
  opts: { now?: Date; bypassCooldown?: boolean } = {},
): Promise<RequestCodeResult> {
  const phone = normalizePhone(rawPhone);
  if (!PHONE_RE.test(phone)) return { ok: false, code: "invalid" };
  const now = opts.now ?? new Date();
  const code = generateCode();

  // Advisory lock serializes per-phone issuance so the cooldown check
  // and the insert are atomic — concurrent resends can't both pass.
  return db.transaction(async (tx) => {
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtext(${phone}))`,
    );

    if (!opts.bypassCooldown) {
      const [latest] = await tx
        .select({ createdAt: schema.lookupCodes.createdAt })
        .from(schema.lookupCodes)
        .where(eq(schema.lookupCodes.phone, phone))
        .orderBy(desc(schema.lookupCodes.createdAt))
        .limit(1);
      if (latest) {
        const waitMs =
          RESEND_COOLDOWN_MS - (now.getTime() - latest.createdAt.getTime());
        if (waitMs > 0) {
          return {
            ok: false as const,
            code: "cooldown" as const,
            retryAfterSec: Math.ceil(waitMs / 1000),
          };
        }
      }
    }

    // Supersede earlier unused codes — only the newest may verify.
    await tx
      .update(schema.lookupCodes)
      .set({ usedAt: now })
      .where(
        and(
          eq(schema.lookupCodes.phone, phone),
          isNull(schema.lookupCodes.usedAt),
        ),
      );

    await tx.insert(schema.lookupCodes).values({
      phone,
      codeHash: hashCode(phone, code),
      expiresAt: new Date(now.getTime() + CODE_TTL_MS),
    });
    return { ok: true as const, devCode: code };
  });
}

export interface LookupBooking {
  id: string;
  branchName: string;
  roomName: string;
  startAt: Date;
  endAt: Date;
  partySize: number;
  status: string;
  totalPrice: number;
  guestName: string;
}

export type VerifyCodeResult =
  | { ok: true; bookings: LookupBooking[] }
  | { ok: false; code: "invalid" };

/**
 * Verifies phone + 6-digit code. Failures are all `invalid` with no
 * extra fields — unknown phone, expired, used, locked, or wrong code
 * are indistinguishable to the caller (attempt counts would be an
 * oracle for "a live code exists for this phone"). Single-use.
 *
 * The whole check runs under a per-phone advisory lock: without it,
 * N parallel requests could all read attempts=0 and each test a hash,
 * bypassing MAX_ATTEMPTS.
 */
export async function verifyLookupCode(
  db: Db,
  rawPhone: string,
  code: string,
  opts: { now?: Date } = {},
): Promise<VerifyCodeResult> {
  const phone = normalizePhone(rawPhone);
  const now = opts.now ?? new Date();
  if (!PHONE_RE.test(phone) || !/^\d{6}$/.test(code)) {
    return { ok: false, code: "invalid" };
  }

  const verified = await db.transaction(async (tx) => {
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtext(${phone}))`,
    );

    const [rec] = await tx
      .select()
      .from(schema.lookupCodes)
      .where(
        and(
          eq(schema.lookupCodes.phone, phone),
          isNull(schema.lookupCodes.usedAt),
          gt(schema.lookupCodes.expiresAt, now),
        ),
      )
      .orderBy(desc(schema.lookupCodes.createdAt))
      .limit(1);

    if (!rec || rec.attempts >= MAX_ATTEMPTS) return false;

    const expected = Buffer.from(rec.codeHash, "hex");
    const actual = Buffer.from(hashCode(phone, code), "hex");
    if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) {
      await tx
        .update(schema.lookupCodes)
        .set({ attempts: sql`${schema.lookupCodes.attempts} + 1` })
        .where(
          and(
            eq(schema.lookupCodes.id, rec.id),
            lt(schema.lookupCodes.attempts, MAX_ATTEMPTS),
          ),
        );
      return false;
    }

    const used = await tx
      .update(schema.lookupCodes)
      .set({ usedAt: now })
      .where(
        and(
          eq(schema.lookupCodes.id, rec.id),
          isNull(schema.lookupCodes.usedAt),
          lt(schema.lookupCodes.attempts, MAX_ATTEMPTS),
          gt(schema.lookupCodes.expiresAt, now),
        ),
      )
      .returning({ id: schema.lookupCodes.id });
    return used.length > 0;
  });

  if (!verified) return { ok: false, code: "invalid" };

  const rows = await db
    .select({
      id: schema.slotBookings.id,
      branchName: schema.branches.name,
      roomName: schema.rooms.name,
      startAt: schema.slotBookings.startAt,
      endAt: schema.slotBookings.endAt,
      partySize: schema.slotBookings.partySize,
      status: schema.slotBookings.status,
      totalPrice: schema.slotBookings.totalPrice,
      guestName: schema.customers.name,
    })
    .from(schema.slotBookings)
    .innerJoin(schema.rooms, eq(schema.slotBookings.roomId, schema.rooms.id))
    .innerJoin(
      schema.branches,
      eq(schema.slotBookings.branchId, schema.branches.id),
    )
    .innerJoin(
      schema.customers,
      eq(schema.slotBookings.customerId, schema.customers.id),
    )
    .where(eq(schema.customers.phone, phone))
    .orderBy(desc(schema.slotBookings.startAt))
    .limit(50);

  // 스케줄러가 없는 MVP — 조회 시점에도 due 출입 패스를 lazy 발송한다.
  // 발송 실패가 조회 결과를 깨지 않게 건당 격리한다.
  for (const b of rows) {
    if (b.status !== "confirmed") continue;
    try {
      await deliverDuePass(db, b.id);
    } catch {
      // mock delivery failure must not break the lookup
    }
  }

  return { ok: true, bookings: rows };
}
