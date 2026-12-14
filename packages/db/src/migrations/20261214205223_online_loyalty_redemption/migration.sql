ALTER TABLE "loyalty_accounts" ADD COLUMN "points_held" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "sales" ADD COLUMN "loyalty_points_requested" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "sales" ADD COLUMN "loyalty_value_minor" bigint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "loyalty_accounts" ADD CONSTRAINT "loyalty_accounts_points_held_check" CHECK ("points_held" >= 0);--> statement-breakpoint
ALTER TABLE "loyalty_accounts" ADD CONSTRAINT "loyalty_accounts_points_held_lte_balance_check" CHECK ("points_held" <= "points_balance");--> statement-breakpoint
ALTER TABLE "sales" ADD CONSTRAINT "sales_loyalty_points_requested_check" CHECK ("loyalty_points_requested" >= 0);--> statement-breakpoint
ALTER TABLE "sales" ADD CONSTRAINT "sales_loyalty_value_minor_check" CHECK ("loyalty_value_minor" >= 0);--> statement-breakpoint
ALTER TABLE "sales" ADD CONSTRAINT "sales_loyalty_value_lte_total_check" CHECK ("loyalty_value_minor" <= "total_minor");