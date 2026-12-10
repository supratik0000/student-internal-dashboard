CREATE TYPE "public"."mock_kind" AS ENUM('mcq', 'written');--> statement-breakpoint
ALTER TYPE "public"."file_kind" ADD VALUE 'question_paper';--> statement-breakpoint
ALTER TYPE "public"."file_kind" ADD VALUE 'answer_sheet';--> statement-breakpoint
ALTER TYPE "public"."file_kind" ADD VALUE 'webcam';--> statement-breakpoint
CREATE TABLE "mock_attempt_files" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"attempt_id" uuid NOT NULL,
	"file_id" uuid NOT NULL,
	"position" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "mock_attempt_files_file_id_unique" UNIQUE("file_id")
);
--> statement-breakpoint
ALTER TABLE "mock_questions" ALTER COLUMN "options" SET DEFAULT '{}';--> statement-breakpoint
ALTER TABLE "mock_questions" ALTER COLUMN "correct_index" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "mock_attempts" ADD COLUMN "checker_id" uuid;--> statement-breakpoint
ALTER TABLE "mock_attempts" ADD COLUMN "assigned_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "mock_attempts" ADD COLUMN "checked_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "mock_attempts" ADD COLUMN "question_marks" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "mock_attempts" ADD COLUMN "feedback" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "mock_attempts" ADD COLUMN "remark" text;--> statement-breakpoint
ALTER TABLE "mock_attempts" ADD COLUMN "camera_events" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "mock_tests" ADD COLUMN "kind" "mock_kind" DEFAULT 'mcq' NOT NULL;--> statement-breakpoint
ALTER TABLE "mock_tests" ADD COLUMN "webcam" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "mock_tests" ADD COLUMN "upload_minutes" integer DEFAULT 15 NOT NULL;--> statement-breakpoint
ALTER TABLE "mock_tests" ADD COLUMN "paper_url" text;--> statement-breakpoint
ALTER TABLE "mock_attempt_files" ADD CONSTRAINT "mock_attempt_files_attempt_id_mock_attempts_id_fk" FOREIGN KEY ("attempt_id") REFERENCES "public"."mock_attempts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "mock_attempt_files" ADD CONSTRAINT "mock_attempt_files_file_id_uploaded_files_id_fk" FOREIGN KEY ("file_id") REFERENCES "public"."uploaded_files"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "mock_attempt_files_attempt_idx" ON "mock_attempt_files" USING btree ("attempt_id","created_at");--> statement-breakpoint
ALTER TABLE "mock_attempts" ADD CONSTRAINT "mock_attempts_checker_id_users_id_fk" FOREIGN KEY ("checker_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "mock_attempts_checker_idx" ON "mock_attempts" USING btree ("checker_id","checked_at");