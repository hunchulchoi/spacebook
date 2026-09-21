ALTER TABLE "slot_bookings" ADD COLUMN "updated_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "slot_bookings" ADD COLUMN "updated_by" text;