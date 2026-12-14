CREATE TYPE "priority_fee_status" AS ENUM('NONE', 'PENDING', 'PAID', 'REFUNDED', 'CREDITED', 'FORFEITED');--> statement-breakpoint
CREATE TYPE "reservation_payment_status" AS ENUM('PENDING', 'SUCCEEDED', 'REFUNDED', 'CREDITED', 'FAILED');--> statement-breakpoint
CREATE TABLE "reservation_payments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"reservation_id" uuid NOT NULL,
	"amount_minor" bigint NOT NULL,
	"provider" text NOT NULL,
	"provider_reference" text,
	"idempotency_key" text NOT NULL UNIQUE,
	"status" "reservation_payment_status" DEFAULT 'PENDING'::"reservation_payment_status" NOT NULL,
	"paid_at" timestamp with time zone,
	"refunded_at" timestamp with time zone,
	"credited_at" timestamp with time zone,
	"refund_reference" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "reservation_payments_provider_reference_key" UNIQUE("provider","provider_reference"),
	CONSTRAINT "reservation_payments_amount_minor_positive_check" CHECK ("amount_minor" > 0)
);
--> statement-breakpoint
ALTER TABLE "branch_settings" ADD COLUMN "priority_fee_minor" bigint DEFAULT 20000 NOT NULL;--> statement-breakpoint
ALTER TABLE "reservations" ADD COLUMN "priority_fee_status" "priority_fee_status" DEFAULT 'NONE'::"priority_fee_status" NOT NULL;--> statement-breakpoint
ALTER TABLE "reservations" ADD COLUMN "priority_fee_minor" bigint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "sales" ADD COLUMN "priority_credit_minor" bigint DEFAULT 0 NOT NULL;--> statement-breakpoint
CREATE INDEX "reservation_payments_reservation_idx" ON "reservation_payments" ("reservation_id");--> statement-breakpoint
ALTER TABLE "reservation_payments" ADD CONSTRAINT "reservation_payments_reservation_id_reservations_id_fkey" FOREIGN KEY ("reservation_id") REFERENCES "reservations"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "branch_settings" ADD CONSTRAINT "branch_settings_priority_fee_minor_check" CHECK ("priority_fee_minor" >= 0);--> statement-breakpoint
ALTER TABLE "reservations" ADD CONSTRAINT "reservations_priority_fee_minor_check" CHECK ("priority_fee_minor" >= 0);--> statement-breakpoint
ALTER TABLE "reservations" ADD CONSTRAINT "reservations_priority_fee_status_amount_check" CHECK ("priority_fee_status" <> 'NONE' OR "priority_fee_minor" = 0);--> statement-breakpoint
ALTER TABLE "sales" ADD CONSTRAINT "sales_priority_credit_minor_check" CHECK ("priority_credit_minor" >= 0);--> statement-breakpoint
ALTER TABLE "sales" ADD CONSTRAINT "sales_priority_credit_lte_total_check" CHECK ("priority_credit_minor" <= "total_minor");