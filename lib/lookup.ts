import { createHash, randomInt } from "node:crypto";
import { and, desc, eq, gt, isNull, lt, sql } from "drizzle-orm";
import { schema, type Db } from "@/db";
import { normalizePhone } from "@/lib/checkout";

export const CODE_TTL_MS = 5 * 60 * 1000;
export const RESEND_COOLDOWN_MS = 60 * 1000;
export const MAX_ATTEMPTS = 5;

const PHONE_RE = /^01[0-9]\d{7,8}$/;

export function generateCode(): string {
  return String(randomInt(0, 1_000_000)).padStart(6, "0");
}

/** Hash binds the code to the phone — a leaked hash opens nothing else. */
export function hashCode(phone: string, code: string): string {
  return createHash("sha256").update(`${phone}:${code}`).digest("hex");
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

  if (!opts.bypassCooldown) {
    const [latest] = await db
      .select({ createdAt: schema.lookupCodes.createdAt })
      .from(schema.lookupCodes)
      .where(eq(schema.lookupCodes.phone, phone))
      .orderBy(desc(schema.lookupCodes.createdAt))
      .limit(1);
    if (latest) {
      const waitMs = RESEND_COOLDOWN_MS - (now.getTime() - latest.createdAt.getTime());
      if (waitMs > 0) {
        return {
          ok: false,
          code: "cooldown",
          retryAfterSec: Math.ceil(waitMs / 1000),
        };
      }
    }
  }

  const code = generateCode();
  await db.insert(schema.lookupCodes).values({
    phone,
    codeHash: hashCode(phone, code),
    expiresAt: new Date(now.getTime() + CODE_TTL_MS),
  });
  return { ok: true, devCode: code };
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
  | { ok: false; code: "invalid"; attemptsLeft?: number };

/**
 * Verifies phone + 6-digit code. Failures are all `invalid` —
 * unknown phone, expired, used, locked, or wrong code are
 * indistinguishable to the caller. Single-use: success marks usedAt.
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

  const [rec] = await db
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

  if (!rec || rec.attempts >= MAX_ATTEMPTS) {
    return { ok: false, code: "invalid" };
  }

  if (rec.codeHash !== hashCode(phone, code)) {
    await db
      .update(schema.lookupCodes)
      .set({ attempts: sql`${schema.lookupCodes.attempts} + 1` })
      .where(
        and(
          eq(schema.lookupCodes.id, rec.id),
          lt(schema.lookupCodes.attempts, MAX_ATTEMPTS),
        ),
      );
    const left = MAX_ATTEMPTS - (rec.attempts + 1);
    return { ok: false, code: "invalid", attemptsLeft: Math.max(0, left) };
  }

  // Atomic single-use: only one concurrent verifier can flip usedAt.
  const used = await db
    .update(schema.lookupCodes)
    .set({ usedAt: now })
    .where(
      and(
        eq(schema.lookupCodes.id, rec.id),
        isNull(schema.lookupCodes.usedAt),
      ),
    )
    .returning({ id: schema.lookupCodes.id });
  if (used.length === 0) return { ok: false, code: "invalid" };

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
    .orderBy(desc(schema.slotBookings.startAt));

  return { ok: true, bookings: rows };
}
