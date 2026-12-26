CREATE TYPE "public"."ai_provider" AS ENUM('deepgram', 'elevenlabs', 'cartesia', 'openai', 'anthropic', 'google', 'openrouter');--> statement-breakpoint
CREATE TABLE "integrations" (
	"business_id" uuid NOT NULL,
	"provider" "ai_provider" NOT NULL,
	"encrypted_key" text NOT NULL,
	"saved_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "integrations_business_id_provider_pk" PRIMARY KEY("business_id","provider")
);
--> statement-breakpoint
ALTER TABLE "businesses" ADD COLUMN "speech_to_text_provider" "ai_provider";--> statement-breakpoint
ALTER TABLE "businesses" ADD COLUMN "speech_to_text_model" text;--> statement-breakpoint
ALTER TABLE "businesses" ADD COLUMN "text_to_speech_provider" "ai_provider";--> statement-breakpoint
ALTER TABLE "businesses" ADD COLUMN "text_to_speech_model" text;--> statement-breakpoint
ALTER TABLE "businesses" ADD COLUMN "voice" text;--> statement-breakpoint
ALTER TABLE "businesses" ADD COLUMN "language_model_provider" "ai_provider";--> statement-breakpoint
ALTER TABLE "businesses" ADD COLUMN "language_model" text;--> statement-breakpoint
ALTER TABLE "integrations" ADD CONSTRAINT "integrations_business_id_businesses_id_fk" FOREIGN KEY ("business_id") REFERENCES "public"."businesses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "businesses" ADD CONSTRAINT "businesses_speech_to_text_key_fk" FOREIGN KEY ("id","speech_to_text_provider") REFERENCES "public"."integrations"("business_id","provider") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "businesses" ADD CONSTRAINT "businesses_text_to_speech_key_fk" FOREIGN KEY ("id","text_to_speech_provider") REFERENCES "public"."integrations"("business_id","provider") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "businesses" ADD CONSTRAINT "businesses_language_model_key_fk" FOREIGN KEY ("id","language_model_provider") REFERENCES "public"."integrations"("business_id","provider") ON DELETE no action ON UPDATE no action;