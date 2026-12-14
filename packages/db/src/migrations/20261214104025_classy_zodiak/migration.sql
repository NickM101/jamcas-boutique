CREATE TYPE "payment_event_state" AS ENUM('RECEIVED', 'PROCESSED', 'IGNORED', 'FAILED');--> statement-breakpoint
CREATE TYPE "payment_method" AS ENUM('CASH', 'MPESA', 'CARD');--> statement-breakpoint
CREATE TYPE "payment_status" AS ENUM('PENDING', 'SUCCEEDED', 'FAILED');--> statement-breakpoint
CREATE TYPE "sale_channel" AS ENUM('ONLINE', 'POS');--> statement-breakpoint
CREATE TYPE "sale_status" AS ENUM('PENDING_PAYMENT', 'PAID', 'COMPLETED', 'CANCELLED', 'EXPIRED');--> statement-breakpoint
CREATE TABLE "payment_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"provider" text NOT NULL,
	"provider_event_id" text NOT NULL,
	"event_type" text,
	"sale_id" uuid,
	"payload" jsonb,
	"state" "payment_event_state" DEFAULT 'RECEIVED'::"payment_event_state" NOT NULL,
	"processed_at" timestamp with time zone,
	"error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "payment_events_provider_event_key" UNIQUE("provider","provider_event_id")
);
--> statement-breakpoint
CREATE TABLE "payments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"sale_id" uuid NOT NULL,
	"method" "payment_method" NOT NULL,
	"status" "payment_status" DEFAULT 'PENDING'::"payment_status" NOT NULL,
	"amount_minor" bigint NOT NULL,
	"provider" text,
	"provider_reference" text,
	"idempotency_key" text NOT NULL UNIQUE,
	"received_by_user_id" text,
	"paid_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "payments_provider_reference_key" UNIQUE("provider","provider_reference"),
	CONSTRAINT "payments_amount_minor_positive_check" CHECK ("amount_minor" > 0)
);
--> statement-breakpoint
CREATE TABLE "sale_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"sale_id" uuid NOT NULL,
	"variant_id" uuid NOT NULL,
	"quantity" integer NOT NULL,
	"unit_price_minor" bigint NOT NULL,
	"discount_minor" bigint DEFAULT 0 NOT NULL,
	"line_total_minor" bigint NOT NULL,
	"sku_snapshot" text NOT NULL,
	"product_name_snapshot" text NOT NULL,
	"size_snapshot" text,
	"colour_snapshot" text,
	CONSTRAINT "sale_items_sale_variant_key" UNIQUE("sale_id","variant_id"),
	CONSTRAINT "sale_items_quantity_positive_check" CHECK ("quantity" > 0),
	CONSTRAINT "sale_items_unit_price_minor_check" CHECK ("unit_price_minor" >= 0),
	CONSTRAINT "sale_items_discount_minor_check" CHECK ("discount_minor" >= 0),
	CONSTRAINT "sale_items_discount_lte_line_check" CHECK ("discount_minor" <= "unit_price_minor" * "quantity"),
	CONSTRAINT "sale_items_line_total_check" CHECK ("line_total_minor" = "unit_price_minor" * "quantity" - "discount_minor")
);
--> statement-breakpoint
CREATE TABLE "sale_status_history" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"sale_id" uuid NOT NULL,
	"from_status" "sale_status",
	"to_status" "sale_status" NOT NULL,
	"actor_user_id" text,
	"reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sale_status_history_transition_check" CHECK ("from_status" IS DISTINCT FROM "to_status")
);
--> statement-breakpoint
CREATE TABLE "sales" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"reference" text NOT NULL UNIQUE,
	"idempotency_key" text NOT NULL UNIQUE,
	"channel" "sale_channel" NOT NULL,
	"branch_id" uuid NOT NULL,
	"customer_profile_id" uuid,
	"created_by_user_id" text,
	"status" "sale_status" DEFAULT 'PENDING_PAYMENT'::"sale_status" NOT NULL,
	"subtotal_minor" bigint NOT NULL,
	"discount_minor" bigint DEFAULT 0 NOT NULL,
	"total_minor" bigint NOT NULL,
	"amount_paid_minor" bigint DEFAULT 0 NOT NULL,
	"balance_due_minor" bigint GENERATED ALWAYS AS (total_minor - amount_paid_minor) STORED NOT NULL,
	"discount_reason" text,
	"expires_at" timestamp with time zone,
	"completed_at" timestamp with time zone,
	"cancelled_at" timestamp with time zone,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sales_subtotal_minor_check" CHECK ("subtotal_minor" >= 0),
	CONSTRAINT "sales_discount_minor_check" CHECK ("discount_minor" >= 0),
	CONSTRAINT "sales_discount_lte_subtotal_check" CHECK ("discount_minor" <= "subtotal_minor"),
	CONSTRAINT "sales_total_check" CHECK ("total_minor" = "subtotal_minor" - "discount_minor"),
	CONSTRAINT "sales_amount_paid_minor_check" CHECK ("amount_paid_minor" >= 0),
	CONSTRAINT "sales_amount_paid_lte_total_check" CHECK ("amount_paid_minor" <= "total_minor")
);
--> statement-breakpoint
ALTER TABLE "branch_settings" ADD COLUMN "max_discount_percent" integer DEFAULT 10 NOT NULL;--> statement-breakpoint
ALTER TABLE "branch_settings" ADD COLUMN "online_sale_hold_minutes" integer DEFAULT 30 NOT NULL;--> statement-breakpoint
CREATE INDEX "payment_events_sale_idx" ON "payment_events" ("sale_id");--> statement-breakpoint
CREATE INDEX "payments_sale_idx" ON "payments" ("sale_id");--> statement-breakpoint
CREATE INDEX "sale_items_variant_idx" ON "sale_items" ("variant_id");--> statement-breakpoint
CREATE INDEX "sale_status_history_sale_created_idx" ON "sale_status_history" ("sale_id","created_at");--> statement-breakpoint
CREATE INDEX "sales_branch_status_created_idx" ON "sales" ("branch_id","status","created_at");--> statement-breakpoint
CREATE INDEX "sales_customer_profile_idx" ON "sales" ("customer_profile_id");--> statement-breakpoint
CREATE INDEX "sales_status_expires_idx" ON "sales" ("status","expires_at");--> statement-breakpoint
ALTER TABLE "payment_events" ADD CONSTRAINT "payment_events_sale_id_sales_id_fkey" FOREIGN KEY ("sale_id") REFERENCES "sales"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_sale_id_sales_id_fkey" FOREIGN KEY ("sale_id") REFERENCES "sales"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_received_by_user_id_user_id_fkey" FOREIGN KEY ("received_by_user_id") REFERENCES "user"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "sale_items" ADD CONSTRAINT "sale_items_sale_id_sales_id_fkey" FOREIGN KEY ("sale_id") REFERENCES "sales"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "sale_items" ADD CONSTRAINT "sale_items_variant_id_product_variants_id_fkey" FOREIGN KEY ("variant_id") REFERENCES "product_variants"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "sale_status_history" ADD CONSTRAINT "sale_status_history_sale_id_sales_id_fkey" FOREIGN KEY ("sale_id") REFERENCES "sales"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "sale_status_history" ADD CONSTRAINT "sale_status_history_actor_user_id_user_id_fkey" FOREIGN KEY ("actor_user_id") REFERENCES "user"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "sales" ADD CONSTRAINT "sales_branch_id_branches_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "sales" ADD CONSTRAINT "sales_customer_profile_id_customer_profiles_id_fkey" FOREIGN KEY ("customer_profile_id") REFERENCES "customer_profiles"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "sales" ADD CONSTRAINT "sales_created_by_user_id_user_id_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "user"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "branch_settings" ADD CONSTRAINT "branch_settings_max_discount_percent_check" CHECK ("max_discount_percent" >= 0 AND "max_discount_percent" <= 100);--> statement-breakpoint
ALTER TABLE "branch_settings" ADD CONSTRAINT "branch_settings_online_sale_hold_minutes_check" CHECK ("online_sale_hold_minutes" > 0);