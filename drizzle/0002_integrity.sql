ALTER TABLE "rooms" ADD CONSTRAINT "rooms_branch_id_id_uq" UNIQUE("branch_id","id");--> statement-breakpoint
ALTER TABLE "slot_bookings" ADD CONSTRAINT "slot_bookings_branch_room_fk" FOREIGN KEY ("branch_id","room_id") REFERENCES "public"."rooms"("branch_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "slot_bookings" ADD CONSTRAINT "slot_bookings_time_valid" CHECK ("slot_bookings"."end_at" > "slot_bookings"."start_at");--> statement-breakpoint
ALTER TABLE "slot_bookings" ADD CONSTRAINT "slot_bookings_status_valid" CHECK ("slot_bookings"."status" IN ('confirmed', 'in_use', 'cancelled', 'blocked'));
