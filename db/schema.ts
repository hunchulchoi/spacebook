import {
  pgTable,
  uuid,
  text,
  integer,
  doublePrecision,
  timestamp,
  index,
  unique,
  uniqueIndex,
  check,
  foreignKey,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

export const BOOKING_STATUSES = [
  "confirmed",
  "in_use",
  "cancelled",
  "blocked",
] as const;
export type BookingStatus = (typeof BOOKING_STATUSES)[number];

export const branches = pgTable("branches", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  address: text("address").notNull().default(""),
  phone: text("phone").notNull().default(""),
  openHour: integer("open_hour").notNull().default(9),
  closeHour: integer("close_hour").notNull().default(22),
  latitude: doublePrecision("latitude"),
  longitude: doublePrecision("longitude"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const rooms = pgTable(
  "rooms",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    branchId: uuid("branch_id")
      .notNull()
      .references(() => branches.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    /** room category for search filters — dance/acting/musical/vocal/instrument/etc */
    type: text("type").notNull().default("etc"),
    capacity: integer("capacity").notNull().default(4),
    sizeM2: integer("size_m2").notNull().default(0),
    hourlyPrice: integer("hourly_price").notNull().default(0),
    /** Per-hour surcharge for each guest beyond BASE_HEADCOUNT (docs/07). */
    extraPersonFeeHourly: integer("extra_person_fee_hourly")
      .notNull()
      .default(5000),
    /** MinIO object URL — binaries live in S3, never Postgres */
    photoUrl: text("photo_url"),
    /** Additional room gallery URLs; photoUrl remains the card cover for compatibility. */
    photoUrls: text("photo_urls").array().notNull().default([]),
    /** Cleaning turnaround buffer after each booking — 0/15/30 min. */
    bufferMinutes: integer("buffer_minutes").notNull().default(0),
    amenities: text("amenities").array().notNull().default([]),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("rooms_branch_id_idx").on(t.branchId),
    // composite target for slot_bookings(branch_id, room_id) FK —
    // guarantees a booking's branch matches its room's branch.
    unique("rooms_branch_id_id_uq").on(t.branchId, t.id),
    check(
      "rooms_buffer_minutes_valid",
      sql`${t.bufferMinutes} IN (0, 15, 30)`,
    ),
  ],
);

export const customers = pgTable(
  "customers",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: text("name").notNull(),
    phone: text("phone").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [unique("customers_phone_uq").on(t.phone)],
);

/**
 * One-time 6-digit codes for guest booking lookup (issue #22).
 * Codes are hashed (never stored/rendered raw), expire, single-use,
 * and attempts are bounded — see lib/lookup.ts.
 */
export const lookupCodes = pgTable(
  "lookup_codes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    phone: text("phone").notNull(),
    codeHash: text("code_hash").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    attempts: integer("attempts").notNull().default(0),
    usedAt: timestamp("used_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [index("lookup_codes_phone_idx").on(t.phone)],
);

/**
 * Double-booking is enforced at the DB layer by an exclusion constraint
 * (see drizzle/0001_*.sql):
 *   EXCLUDE USING gist (room_id WITH =, tstzrange(start_at, end_at) WITH &&)
 *   WHERE (status IN ('confirmed','in_use','blocked'))
 */
export const slotBookings = pgTable(
  "slot_bookings",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    branchId: uuid("branch_id")
      .notNull()
      .references(() => branches.id, { onDelete: "cascade" }),
    roomId: uuid("room_id")
      .notNull()
      .references(() => rooms.id, { onDelete: "cascade" }),
    customerId: uuid("customer_id").references(() => customers.id, {
      onDelete: "set null",
    }),
    startAt: timestamp("start_at", { withTimezone: true }).notNull(),
    endAt: timestamp("end_at", { withTimezone: true }).notNull(),
    partySize: integer("party_size").notNull().default(1),
    status: text("status").notNull().default("confirmed"),
    totalPrice: integer("total_price").notNull().default(0),
    /** client-generated key — double-submit returns the existing row */
    idempotencyKey: text("idempotency_key"),
    /** audit stubs — populated by admin move/resize and future mutations */
    updatedAt: timestamp("updated_at", { withTimezone: true }),
    updatedBy: text("updated_by"),
    /** refund tier (0/50/100) + amount applied at cancellation */
    refundRate: integer("refund_rate"),
    refundAmount: integer("refund_amount"),
    /** operator note for status='blocked' rows (emergency block reason) */
    blockReason: text("block_reason"),
    /** shared id for one emergency-block batch — undo is scoped to it */
    blockBatchId: uuid("block_batch_id"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("slot_bookings_room_time_idx").on(t.roomId, t.startAt),
    index("slot_bookings_branch_time_idx").on(t.branchId, t.startAt),
    // partial unique — double-submit with the same key replays the row
    uniqueIndex("slot_bookings_idem_uq")
      .on(t.idempotencyKey)
      .where(sql`${t.idempotencyKey} IS NOT NULL`),
    foreignKey({
      columns: [t.branchId, t.roomId],
      foreignColumns: [rooms.branchId, rooms.id],
      name: "slot_bookings_branch_room_fk",
    }).onDelete("cascade"),
    check("slot_bookings_time_valid", sql`${t.endAt} > ${t.startAt}`),
    check(
      "slot_bookings_status_valid",
      sql`${t.status} IN ('confirmed', 'in_use', 'cancelled', 'blocked')`,
    ),
  ],
);

/**
 * Smart access pass (issue #21) — one per confirmed booking. The
 * doorlock PIN is derived via HMAC(bookingId) so it is never stored;
 * this table only tracks delivery state + resend audit.
 */
export const accessPasses = pgTable(
  "access_passes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    bookingId: uuid("booking_id")
      .notNull()
      .references(() => slotBookings.id, { onDelete: "cascade" }),
    /** delivery time = booking start − 30 min */
    scheduledAt: timestamp("scheduled_at", { withTimezone: true }).notNull(),
    status: text("status").notNull().default("pending"), // pending|sent|failed
    sentAt: timestamp("sent_at", { withTimezone: true }),
    resendCount: integer("resend_count").notNull().default(0),
    lastAttemptAt: timestamp("last_attempt_at", { withTimezone: true }),
    updatedBy: text("updated_by"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    uniqueIndex("access_passes_booking_uq").on(t.bookingId),
    index("access_passes_due_idx").on(t.status, t.scheduledAt),
    check(
      "access_passes_status_valid",
      sql`${t.status} IN ('pending', 'sent', 'failed')`,
    ),
  ],
);
