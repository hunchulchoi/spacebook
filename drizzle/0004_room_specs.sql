ALTER TABLE "rooms" ADD COLUMN "size_m2" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "rooms" ADD COLUMN "photo_url" text;--> statement-breakpoint
ALTER TABLE "rooms" ADD COLUMN "amenities" text[] DEFAULT '{}' NOT NULL;