import { createHmac, timingSafeEqual } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { schema, type Db } from "@/db";

/** PIN 발송 시점: 입실(예약 시작) 30분 전 */
export const ACCESS_LEAD_MS = 30 * 60 * 1000;
/** 재발송 쿨다운 */
export const RESEND_COOLDOWN_MS = 60 * 1000;
/** 알림톡 mock이 결정적으로 실패하는 전화번호 접미사 */
export const MOCK_FAIL_SUFFIX = "0000";

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

function pinSecret(): string {
  const s = process.env.ACCESS_PIN_SECRET;
  if (!s) {
    if (process.env.NODE_ENV === "production") {
      throw new Error("ACCESS_PIN_SECRET is not set");
    }
    return "spacebook-access-pin-dev-secret";
  }
  return s;
}

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * 4자리 도어락 PIN을 bookingId에서 HMAC으로 유도한다. 테이블에 평문을
 * 저장하지 않으므로 access_passes 유출만으로는 PIN을 알 수 없다.
 * 소문자로 정규화 — UUID는 대소문자를 구분하지 않지만 HMAC은 구분한다.
 */
export function derivePin(bookingId: string): string {
  const h = createHmac("sha256", pinSecret())
    .update(`pin:${bookingId.toLowerCase()}`)
    .digest();
  return String((h.readUInt32BE(0) % 9000) + 1000);
}

export function maskPin(pin: string): string {
  return "*".repeat(pin.length);
}

const fmtKST = (d: Date): string =>
  new Intl.DateTimeFormat("ko-KR", {
    month: "long",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "Asia/Seoul",
  }).format(d);

export interface AlimtalkResult {
  ok: boolean;
  reason?: string;
  /** 발송 메시지 본문 — PIN 평문 포함, 로그에 찍지 않는다 */
  message: string;
}

/**
 * 알림톡 mock 어댑터 — 실제 프로바이더를 호출하지 않는다.
 * 전화번호가 MOCK_FAIL_SUFFIX로 끝나면 결정적으로 실패한다.
 * 로그 라인에는 마스킹된 PIN만 남긴다.
 */
export function sendAlimtalkMock(input: {
  phone: string;
  pin: string;
  roomName: string;
  startAt: Date;
  endAt: Date;
}): AlimtalkResult {
  const message =
    `[스페이스북] ${input.roomName} 입실 안내\n` +
    `이용 시간: ${fmtKST(input.startAt)} ~ ${fmtKST(input.endAt)}\n` +
    `도어락 PIN: ${input.pin} (만료 ${fmtKST(input.endAt)})`;
  console.info(
    `[alimtalk-mock] to=${input.phone.replace(/\d(?=\d{4})/g, "*")} ` +
      `pin=${maskPin(input.pin)} len=${message.length}`,
  );
  if (input.phone.replace(/\D/g, "").endsWith(MOCK_FAIL_SUFFIX)) {
    return { ok: false, reason: "mock_provider_rejected", message };
  }
  return { ok: true, message };
}

/** confirmed 예약에 대해 출입 패스 1건을 보장한다 (멱등). */
export async function ensureAccessPass(
  db: Db | Tx,
  booking: { id: string; startAt: Date },
): Promise<void> {
  await db
    .insert(schema.accessPasses)
    .values({
      bookingId: booking.id,
      scheduledAt: new Date(booking.startAt.getTime() - ACCESS_LEAD_MS),
    })
    .onConflictDoNothing({ target: schema.accessPasses.bookingId });
}

type PassRow = {
  passId: string;
  status: string;
  scheduledAt: Date;
  bookingStatus: string;
  startAt: Date;
  endAt: Date;
  roomName: string;
  phone: string | null;
  resendCount: number;
  lastAttemptAt: Date | null;
};

const passSelect = {
  passId: schema.accessPasses.id,
  status: schema.accessPasses.status,
  scheduledAt: schema.accessPasses.scheduledAt,
  bookingStatus: schema.slotBookings.status,
  startAt: schema.slotBookings.startAt,
  endAt: schema.slotBookings.endAt,
  roomName: schema.rooms.name,
  phone: schema.customers.phone,
  resendCount: schema.accessPasses.resendCount,
  lastAttemptAt: schema.accessPasses.lastAttemptAt,
};

const passQuery = (tx: Tx, bookingId: string) =>
  tx
    .select(passSelect)
    .from(schema.accessPasses)
    .innerJoin(
      schema.slotBookings,
      eq(schema.accessPasses.bookingId, schema.slotBookings.id),
    )
    .innerJoin(schema.rooms, eq(schema.slotBookings.roomId, schema.rooms.id))
    .leftJoin(
      schema.customers,
      eq(schema.slotBookings.customerId, schema.customers.id),
    )
    .where(eq(schema.accessPasses.bookingId, bookingId))
    .limit(1)
    .then((r) => r[0] as PassRow | undefined);

export type DeliverResult =
  | { ok: true; status: "pending" | "sent" | "failed" }
  | { ok: false; code: "no_pass" | "cancelled" };

/**
 * due 상태(pending && now >= scheduledAt)인 패스에 mock 발송을 실행한다.
 * 스케줄러가 없는 MVP이므로 confirm 페이지 렌더 시 lazy하게 호출된다.
 * advisory lock으로 예약별 직렬화 — 동시 요청이 두 번 보내지 않는다.
 */
export async function deliverDuePass(
  db: Db,
  bookingId: string,
  now: Date = new Date(),
): Promise<DeliverResult> {
  if (!UUID_RE.test(bookingId)) return { ok: false, code: "no_pass" };
  return db.transaction(async (tx) => {
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtext(${bookingId}))`,
    );
    const row = await passQuery(tx, bookingId);
    if (!row) return { ok: false as const, code: "no_pass" as const };
    if (row.bookingStatus === "cancelled") {
      return { ok: false as const, code: "cancelled" as const };
    }
    if (now > row.endAt) {
      return { ok: true as const, status: row.status as "pending" | "sent" | "failed" };
    }
    if (row.status !== "pending" || now < row.scheduledAt) {
      return {
        ok: true as const,
        status: row.status as "pending" | "sent" | "failed",
      };
    }

    const res = sendAlimtalkMock({
      phone: row.phone ?? "",
      pin: derivePin(bookingId),
      roomName: row.roomName,
      startAt: row.startAt,
      endAt: row.endAt,
    });
    await tx
      .update(schema.accessPasses)
      .set({
        status: res.ok ? "sent" : "failed",
        sentAt: res.ok ? now : null,
        lastAttemptAt: now,
      })
      .where(eq(schema.accessPasses.id, row.passId));
    return { ok: true as const, status: res.ok ? "sent" : "failed" };
  });
}

export type ResendResult =
  | { ok: true; status: "sent" | "failed" }
  | {
      ok: false;
      code: "no_pass" | "cancelled" | "cooldown" | "expired";
      retryAfterSec?: number;
    };

/** 재발송 — 쿨다운 + resendCount/updatedBy 감사. advisory lock 직렬화. */
export async function resendAccessPass(
  db: Db,
  bookingId: string,
  actor: string,
  now: Date = new Date(),
): Promise<ResendResult> {
  if (!UUID_RE.test(bookingId)) return { ok: false, code: "no_pass" };
  return db.transaction(async (tx) => {
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtext(${bookingId}))`,
    );
    const row = await passQuery(tx, bookingId);
    if (!row) return { ok: false as const, code: "no_pass" as const };
    if (row.bookingStatus === "cancelled") {
      return { ok: false as const, code: "cancelled" as const };
    }
    if (now > row.endAt) {
      return { ok: false as const, code: "expired" as const };
    }
    const last = row.lastAttemptAt;
    if (last) {
      const waitMs = RESEND_COOLDOWN_MS - (now.getTime() - last.getTime());
      if (waitMs > 0) {
        return {
          ok: false as const,
          code: "cooldown" as const,
          retryAfterSec: Math.ceil(waitMs / 1000),
        };
      }
    }

    const res = sendAlimtalkMock({
      phone: row.phone ?? "",
      pin: derivePin(bookingId),
      roomName: row.roomName,
      startAt: row.startAt,
      endAt: row.endAt,
    });
    await tx
      .update(schema.accessPasses)
      .set({
        status: res.ok ? "sent" : "failed",
        sentAt: res.ok ? now : null,
        lastAttemptAt: now,
        resendCount: sql`${schema.accessPasses.resendCount} + 1`,
        updatedBy: actor,
      })
      .where(eq(schema.accessPasses.id, row.passId));
    return { ok: true as const, status: res.ok ? "sent" : "failed" };
  });
}

export type VerifyPinResult =
  | { ok: true }
  | { ok: false; code: "invalid" | "not_due" | "expired" | "no_pass" };

/**
 * PIN 검증 — 유효 구간은 [scheduledAt(입실 30분 전), endAt]. PIN은
 * bookingId에 바인딩되므로 다른 예약의 PIN은 절대 통과하지 않는다.
 */
export async function verifyAccessPin(
  db: Db,
  bookingId: string,
  pin: string,
  now: Date = new Date(),
): Promise<VerifyPinResult> {
  if (!/^\d{4}$/.test(pin)) return { ok: false, code: "invalid" };
  if (!UUID_RE.test(bookingId)) return { ok: false, code: "no_pass" };
  const [row] = await db
    .select({
      scheduledAt: schema.accessPasses.scheduledAt,
      endAt: schema.slotBookings.endAt,
      status: schema.accessPasses.status,
      bookingStatus: schema.slotBookings.status,
    })
    .from(schema.accessPasses)
    .innerJoin(
      schema.slotBookings,
      eq(schema.accessPasses.bookingId, schema.slotBookings.id),
    )
    .where(eq(schema.accessPasses.bookingId, bookingId))
    .limit(1);
  if (!row) return { ok: false, code: "no_pass" };
  if (now < row.scheduledAt) return { ok: false, code: "not_due" };
  if (now > row.endAt) return { ok: false, code: "expired" };
  // 취소·차단된 예약이나 미발송 패스의 PIN은 유효 구간 안에서도 거부
  if (
    (row.bookingStatus !== "confirmed" && row.bookingStatus !== "in_use") ||
    row.status !== "sent"
  ) {
    return { ok: false, code: "invalid" };
  }

  const expected = Buffer.from(derivePin(bookingId));
  const actual = Buffer.from(pin);
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) {
    return { ok: false, code: "invalid" };
  }
  return { ok: true };
}
