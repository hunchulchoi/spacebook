-- Prevent double-booking at the DB layer (btree_gist required for uuid + range).
CREATE EXTENSION IF NOT EXISTS btree_gist;

ALTER TABLE "slot_bookings"
  ADD CONSTRAINT "slot_bookings_no_overlap"
  EXCLUDE USING gist (
    "room_id" WITH =,
    tstzrange("start_at", "end_at") WITH &&
  )
  WHERE ("status" IN ('confirmed', 'in_use'));
