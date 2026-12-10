ALTER TABLE "password_resets" ADD COLUMN "channel" text;--> statement-breakpoint
ALTER TABLE "password_resets" ADD COLUMN "attempts" integer DEFAULT 0 NOT NULL;