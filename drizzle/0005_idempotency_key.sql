ALTER TABLE "slot_bookings" ADD COLUMN "idempotency_key" text;--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "slot_bookings_idem_uq" ON "slot_bookings" ("idempotency_key") WHERE "idempotency_key" IS NOT NULL;
