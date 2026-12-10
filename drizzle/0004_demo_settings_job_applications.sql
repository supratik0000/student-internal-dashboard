CREATE TABLE "job_applications" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"notice_id" uuid NOT NULL,
	"student_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "centres" ADD COLUMN "demo_slots" text[] DEFAULT '{"10:00","12:00","16:00","18:00","19:30"}' NOT NULL;--> statement-breakpoint
ALTER TABLE "centres" ADD COLUMN "demo_closed_days" text[] DEFAULT '{}' NOT NULL;--> statement-breakpoint
ALTER TABLE "centres" ADD COLUMN "demo_seats" integer DEFAULT 5 NOT NULL;--> statement-breakpoint
ALTER TABLE "job_applications" ADD CONSTRAINT "job_applications_notice_id_job_notices_id_fk" FOREIGN KEY ("notice_id") REFERENCES "public"."job_notices"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "job_applications" ADD CONSTRAINT "job_applications_student_id_students_id_fk" FOREIGN KEY ("student_id") REFERENCES "public"."students"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "job_applications_notice_student_idx" ON "job_applications" USING btree ("notice_id","student_id");