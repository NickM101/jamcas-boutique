CREATE TYPE "refund_status" AS ENUM('PENDING', 'SUCCEEDED', 'FAILED');--> statement-breakpoint
CREATE TYPE "return_item_condition" AS ENUM('SELLABLE', 'DAMAGED');--> statement-breakpoint
CREATE TYPE "return_status" AS ENUM('REQUESTED', 'APPROVED', 'REJECTED', 'RECEIVED', 'COMPLETED', 'CANCELLED');--> statement-breakpoint
CREATE TABLE "refunds" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"return_id" uuid NOT NULL,
	"sale_id" uuid NOT NULL,
	"payment_id" uuid,
	"method" "payment_method" NOT NULL,
	"amount_minor" bigint NOT NULL,
	"status" "refund_status" DEFAULT 'PENDING'::"refund_status" NOT NULL,
	"provider" text,
	"provider_reference" text,
	"idempotency_key" text NOT NULL UNIQUE,
	"processed_by_user_id" text,
	"paid_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "refunds_provider_reference_key" UNIQUE("provider","provider_reference"),
	CONSTRAINT "refunds_amount_minor_positive_check" CHECK ("amount_minor" > 0)
);
--> statement-breakpoint
CREATE TABLE "return_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"return_id" uuid NOT NULL,
	"sale_item_id" uuid NOT NULL,
	"variant_id" uuid NOT NULL,
	"quantity" integer NOT NULL,
	"condition" "return_item_condition" NOT NULL,
	"restock" boolean DEFAULT true NOT NULL,
	"unit_refund_minor" bigint NOT NULL,
	"refund_minor" bigint NOT NULL,
	CONSTRAINT "return_items_return_sale_item_key" UNIQUE("return_id","sale_item_id"),
	CONSTRAINT "return_items_quantity_positive_check" CHECK ("quantity" > 0),
	CONSTRAINT "return_items_unit_refund_minor_check" CHECK ("unit_refund_minor" >= 0),
	CONSTRAINT "return_items_refund_minor_check" CHECK ("refund_minor" >= 0),
	CONSTRAINT "return_items_refund_total_check" CHECK ("refund_minor" = "unit_refund_minor" * "quantity")
);
--> statement-breakpoint
CREATE TABLE "return_status_history" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"return_id" uuid NOT NULL,
	"from_status" "return_status",
	"to_status" "return_status" NOT NULL,
	"actor_user_id" text,
	"reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "return_status_history_transition_check" CHECK ("from_status" IS DISTINCT FROM "to_status")
);
--> statement-breakpoint
CREATE TABLE "returns" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"reference" text NOT NULL UNIQUE,
	"sale_id" uuid NOT NULL,
	"branch_id" uuid NOT NULL,
	"customer_profile_id" uuid,
	"status" "return_status" DEFAULT 'REQUESTED'::"return_status" NOT NULL,
	"reason" text NOT NULL,
	"requested_by_user_id" text,
	"processed_by_user_id" text,
	"approved_at" timestamp with time zone,
	"rejected_at" timestamp with time zone,
	"received_at" timestamp with time zone,
	"completed_at" timestamp with time zone,
	"cancelled_at" timestamp with time zone,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "refunds_return_idx" ON "refunds" ("return_id");--> statement-breakpoint
CREATE INDEX "refunds_sale_idx" ON "refunds" ("sale_id");--> statement-breakpoint
CREATE INDEX "return_items_variant_idx" ON "return_items" ("variant_id");--> statement-breakpoint
CREATE INDEX "return_status_history_return_created_idx" ON "return_status_history" ("return_id","created_at");--> statement-breakpoint
CREATE INDEX "returns_sale_idx" ON "returns" ("sale_id");--> statement-breakpoint
CREATE INDEX "returns_branch_status_idx" ON "returns" ("branch_id","status");--> statement-breakpoint
CREATE INDEX "returns_customer_profile_idx" ON "returns" ("customer_profile_id");--> statement-breakpoint
ALTER TABLE "refunds" ADD CONSTRAINT "refunds_return_id_returns_id_fkey" FOREIGN KEY ("return_id") REFERENCES "returns"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "refunds" ADD CONSTRAINT "refunds_sale_id_sales_id_fkey" FOREIGN KEY ("sale_id") REFERENCES "sales"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "refunds" ADD CONSTRAINT "refunds_payment_id_payments_id_fkey" FOREIGN KEY ("payment_id") REFERENCES "payments"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "refunds" ADD CONSTRAINT "refunds_processed_by_user_id_user_id_fkey" FOREIGN KEY ("processed_by_user_id") REFERENCES "user"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "return_items" ADD CONSTRAINT "return_items_return_id_returns_id_fkey" FOREIGN KEY ("return_id") REFERENCES "returns"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "return_items" ADD CONSTRAINT "return_items_sale_item_id_sale_items_id_fkey" FOREIGN KEY ("sale_item_id") REFERENCES "sale_items"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "return_items" ADD CONSTRAINT "return_items_variant_id_product_variants_id_fkey" FOREIGN KEY ("variant_id") REFERENCES "product_variants"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "return_status_history" ADD CONSTRAINT "return_status_history_return_id_returns_id_fkey" FOREIGN KEY ("return_id") REFERENCES "returns"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "return_status_history" ADD CONSTRAINT "return_status_history_actor_user_id_user_id_fkey" FOREIGN KEY ("actor_user_id") REFERENCES "user"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "returns" ADD CONSTRAINT "returns_sale_id_sales_id_fkey" FOREIGN KEY ("sale_id") REFERENCES "sales"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "returns" ADD CONSTRAINT "returns_branch_id_branches_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "returns" ADD CONSTRAINT "returns_customer_profile_id_customer_profiles_id_fkey" FOREIGN KEY ("customer_profile_id") REFERENCES "customer_profiles"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "returns" ADD CONSTRAINT "returns_requested_by_user_id_user_id_fkey" FOREIGN KEY ("requested_by_user_id") REFERENCES "user"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "returns" ADD CONSTRAINT "returns_processed_by_user_id_user_id_fkey" FOREIGN KEY ("processed_by_user_id") REFERENCES "user"("id") ON DELETE SET NULL;