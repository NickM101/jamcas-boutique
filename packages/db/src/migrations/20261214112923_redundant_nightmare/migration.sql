CREATE TYPE "loyalty_transaction_type" AS ENUM('EARN', 'REDEEM', 'EXPIRE', 'ADJUST', 'REVERSE');--> statement-breakpoint
ALTER TYPE "payment_method" ADD VALUE 'LOYALTY';--> statement-breakpoint
CREATE TABLE "loyalty_accounts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"customer_profile_id" uuid NOT NULL UNIQUE,
	"points_balance" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "loyalty_accounts_points_balance_check" CHECK ("points_balance" >= 0)
);
--> statement-breakpoint
CREATE TABLE "loyalty_rules" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"earn_rate_points_per_hundred" integer DEFAULT 1 NOT NULL,
	"redeem_value_minor_per_point" integer DEFAULT 100 NOT NULL,
	"min_redeem_points" integer DEFAULT 100 NOT NULL,
	"max_redeem_percent" integer DEFAULT 50 NOT NULL,
	"effective_from" timestamp with time zone NOT NULL,
	"effective_to" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "loyalty_rules_earn_rate_check" CHECK ("earn_rate_points_per_hundred" > 0),
	CONSTRAINT "loyalty_rules_redeem_value_check" CHECK ("redeem_value_minor_per_point" > 0),
	CONSTRAINT "loyalty_rules_min_redeem_points_check" CHECK ("min_redeem_points" >= 0),
	CONSTRAINT "loyalty_rules_max_redeem_percent_check" CHECK ("max_redeem_percent" >= 0 AND "max_redeem_percent" <= 100),
	CONSTRAINT "loyalty_rules_effective_window_check" CHECK ("effective_to" IS NULL OR "effective_to" > "effective_from")
);
--> statement-breakpoint
CREATE TABLE "loyalty_transactions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"account_id" uuid NOT NULL,
	"sale_id" uuid,
	"payment_id" uuid,
	"type" "loyalty_transaction_type" NOT NULL,
	"points_delta" integer NOT NULL,
	"balance_after" integer NOT NULL,
	"reason" text,
	"actor_user_id" text,
	"idempotency_key" text NOT NULL UNIQUE,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "loyalty_transactions_points_delta_check" CHECK ("points_delta" <> 0),
	CONSTRAINT "loyalty_transactions_balance_after_check" CHECK ("balance_after" >= 0)
);
--> statement-breakpoint
CREATE INDEX "loyalty_rules_effective_from_idx" ON "loyalty_rules" ("effective_from");--> statement-breakpoint
CREATE INDEX "loyalty_transactions_account_created_idx" ON "loyalty_transactions" ("account_id","created_at");--> statement-breakpoint
CREATE INDEX "loyalty_transactions_sale_idx" ON "loyalty_transactions" ("sale_id");--> statement-breakpoint
ALTER TABLE "loyalty_accounts" ADD CONSTRAINT "loyalty_accounts_customer_profile_id_customer_profiles_id_fkey" FOREIGN KEY ("customer_profile_id") REFERENCES "customer_profiles"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "loyalty_transactions" ADD CONSTRAINT "loyalty_transactions_account_id_loyalty_accounts_id_fkey" FOREIGN KEY ("account_id") REFERENCES "loyalty_accounts"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "loyalty_transactions" ADD CONSTRAINT "loyalty_transactions_sale_id_sales_id_fkey" FOREIGN KEY ("sale_id") REFERENCES "sales"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "loyalty_transactions" ADD CONSTRAINT "loyalty_transactions_payment_id_payments_id_fkey" FOREIGN KEY ("payment_id") REFERENCES "payments"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "loyalty_transactions" ADD CONSTRAINT "loyalty_transactions_actor_user_id_user_id_fkey" FOREIGN KEY ("actor_user_id") REFERENCES "user"("id") ON DELETE SET NULL;