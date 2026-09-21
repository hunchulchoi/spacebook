ALTER TABLE "rooms" ADD COLUMN "buffer_minutes" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "slot_bookings" ADD COLUMN "block_reason" text;--> statement-breakpoint
ALTER TABLE "rooms" ADD CONSTRAINT "rooms_buffer_minutes_valid" CHECK ("rooms"."buffer_minutes" IN (0, 15, 30));