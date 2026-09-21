-- Include 'blocked' slots in overlap protection + numeric sanity checks.
ALTER TABLE "slot_bookings" DROP CONSTRAINT "slot_bookings_no_overlap";--> statement-breakpoint
ALTER TABLE "slot_bookings"
  ADD CONSTRAINT "slot_bookings_no_overlap"
  EXCLUDE USING gist (
    "room_id" WITH =,
    tstzrange("start_at", "end_at") WITH &&
  )
  WHERE ("status" IN ('confirmed', 'in_use', 'blocked'));--> statement-breakpoint
ALTER TABLE "rooms" ADD CONSTRAINT "rooms_capacity_positive" CHECK ("capacity" > 0);--> statement-breakpoint
ALTER TABLE "rooms" ADD CONSTRAINT "rooms_hourly_price_nonneg" CHECK ("hourly_price" >= 0);--> statement-breakpoint
ALTER TABLE "branches" ADD CONSTRAINT "branches_open_hour_range" CHECK ("open_hour" >= 0 AND "open_hour" <= 24);--> statement-breakpoint
ALTER TABLE "branches" ADD CONSTRAINT "branches_close_hour_range" CHECK ("close_hour" >= 0 AND "close_hour" <= 24);--> statement-breakpoint
ALTER TABLE "branches" ADD CONSTRAINT "branches_hours_order" CHECK ("open_hour" < "close_hour");--> statement-breakpoint
ALTER TABLE "slot_bookings" ADD CONSTRAINT "slot_bookings_party_size_positive" CHECK ("party_size" > 0);--> statement-breakpoint
ALTER TABLE "slot_bookings" ADD CONSTRAINT "slot_bookings_total_price_nonneg" CHECK ("total_price" >= 0);
