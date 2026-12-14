CREATE TYPE "notification_delivery_status" AS ENUM('PENDING', 'SENT', 'FAILED', 'SKIPPED');--> statement-breakpoint
CREATE TYPE "notification_type" AS ENUM('RESERVATION_CONFIRMED', 'RESERVATION_READY', 'RESERVATION_CANCELLED', 'RESERVATION_COMPLETED', 'RESERVATION_EXPIRED', 'RESERVATION_NO_SHOW', 'SALE_PAID', 'SALE_COMPLETED', 'PAYMENT_RECEIVED', 'APPOINTMENT_REMINDER', 'STAFF_NEW_RESERVATION', 'STAFF_NEW_ONLINE_SALE');--> statement-breakpoint
CREATE TABLE "notifications" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"recipient_user_id" text NOT NULL,
	"type" "notification_type" NOT NULL,
	"title" text NOT NULL,
	"body" text NOT NULL,
	"entity_type" text,
	"entity_id" text,
	"read_at" timestamp with time zone,
	"delivery_status" "notification_delivery_status" DEFAULT 'PENDING'::"notification_delivery_status" NOT NULL,
	"delivery_attempts" integer DEFAULT 0 NOT NULL,
	"sent_at" timestamp with time zone,
	"delivery_error" text,
	"dedupe_key" text NOT NULL UNIQUE,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "notifications_delivery_attempts_check" CHECK ("delivery_attempts" >= 0)
);
--> statement-breakpoint
CREATE INDEX "notifications_recipient_created_idx" ON "notifications" ("recipient_user_id","created_at");--> statement-breakpoint
CREATE INDEX "notifications_delivery_status_created_idx" ON "notifications" ("delivery_status","created_at");--> statement-breakpoint
CREATE INDEX "notifications_entity_idx" ON "notifications" ("entity_type","entity_id");--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_recipient_user_id_user_id_fkey" FOREIGN KEY ("recipient_user_id") REFERENCES "user"("id") ON DELETE CASCADE;