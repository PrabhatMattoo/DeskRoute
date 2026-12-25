ALTER TABLE "phone_numbers" ADD COLUMN "forwarded_from" text;--> statement-breakpoint
ALTER TABLE "phone_numbers" ADD COLUMN "last_call_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "phone_numbers" DROP COLUMN "provider";--> statement-breakpoint
ALTER TABLE "phone_numbers" DROP COLUMN "provider_sid";--> statement-breakpoint
ALTER TABLE "phone_numbers" DROP COLUMN "label";