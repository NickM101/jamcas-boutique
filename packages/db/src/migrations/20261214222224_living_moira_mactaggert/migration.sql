CREATE TABLE "product_recommendations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"run_id" uuid NOT NULL,
	"product_id" uuid NOT NULL,
	"score" integer NOT NULL,
	"reason" text NOT NULL,
	"rank" integer NOT NULL,
	CONSTRAINT "product_recommendations_run_product_key" UNIQUE("run_id","product_id"),
	CONSTRAINT "product_recommendations_run_rank_key" UNIQUE("run_id","rank"),
	CONSTRAINT "product_recommendations_rank_check" CHECK ("rank" > 0),
	CONSTRAINT "product_recommendations_reason_check" CHECK (char_length(btrim("reason")) > 0)
);
--> statement-breakpoint
CREATE TABLE "recommendation_runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"customer_profile_id" uuid NOT NULL,
	"algorithm_version" text NOT NULL,
	"generated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "recommendation_runs_expiry_check" CHECK ("expires_at" > "generated_at")
);
--> statement-breakpoint
CREATE INDEX "product_recommendations_product_idx" ON "product_recommendations" ("product_id");--> statement-breakpoint
CREATE INDEX "recommendation_runs_customer_expiry_idx" ON "recommendation_runs" ("customer_profile_id","expires_at");--> statement-breakpoint
ALTER TABLE "product_recommendations" ADD CONSTRAINT "product_recommendations_run_id_recommendation_runs_id_fkey" FOREIGN KEY ("run_id") REFERENCES "recommendation_runs"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "product_recommendations" ADD CONSTRAINT "product_recommendations_product_id_products_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "recommendation_runs" ADD CONSTRAINT "recommendation_runs_sQgtRCFp4azB_fkey" FOREIGN KEY ("customer_profile_id") REFERENCES "customer_profiles"("id") ON DELETE CASCADE;