CREATE TYPE "measurement_unit" AS ENUM('CM', 'IN');--> statement-breakpoint
CREATE TYPE "customer_event_type" AS ENUM('PRODUCT_VIEW', 'PRODUCT_SEARCH', 'OCCASION_VIEW', 'CATEGORY_VIEW', 'RESERVATION_CREATED', 'SALE_COMPLETED');--> statement-breakpoint
CREATE TABLE "customer_measurement_profiles" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"customer_profile_id" uuid NOT NULL,
	"unit" "measurement_unit" DEFAULT 'CM'::"measurement_unit" NOT NULL,
	"bust_cm" numeric(5,1),
	"waist_cm" numeric(5,1),
	"hips_cm" numeric(5,1),
	"height_cm" numeric(5,1),
	"inseam_cm" numeric(5,1),
	"shoulder_cm" numeric(5,1),
	"sleeve_cm" numeric(5,1),
	"notes" text,
	"recorded_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "customer_measurement_profiles_bust_cm_check" CHECK ("bust_cm" IS NULL OR ("bust_cm" >= 20 AND "bust_cm" <= 300)),
	CONSTRAINT "customer_measurement_profiles_waist_cm_check" CHECK ("waist_cm" IS NULL OR ("waist_cm" >= 20 AND "waist_cm" <= 300)),
	CONSTRAINT "customer_measurement_profiles_hips_cm_check" CHECK ("hips_cm" IS NULL OR ("hips_cm" >= 20 AND "hips_cm" <= 300)),
	CONSTRAINT "customer_measurement_profiles_height_cm_check" CHECK ("height_cm" IS NULL OR ("height_cm" >= 20 AND "height_cm" <= 300)),
	CONSTRAINT "customer_measurement_profiles_inseam_cm_check" CHECK ("inseam_cm" IS NULL OR ("inseam_cm" >= 20 AND "inseam_cm" <= 300)),
	CONSTRAINT "customer_measurement_profiles_shoulder_cm_check" CHECK ("shoulder_cm" IS NULL OR ("shoulder_cm" >= 20 AND "shoulder_cm" <= 300)),
	CONSTRAINT "customer_measurement_profiles_sleeve_cm_check" CHECK ("sleeve_cm" IS NULL OR ("sleeve_cm" >= 20 AND "sleeve_cm" <= 300)),
	CONSTRAINT "customer_measurement_profiles_at_least_one_check" CHECK (num_nonnulls(
				"bust_cm",
				"waist_cm",
				"hips_cm",
				"height_cm",
				"inseam_cm",
				"shoulder_cm",
				"sleeve_cm"
			) > 0)
);
--> statement-breakpoint
CREATE TABLE "customer_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"customer_profile_id" uuid NOT NULL,
	"event_type" "customer_event_type" NOT NULL,
	"product_id" uuid,
	"category_id" uuid,
	"occasion_id" uuid,
	"search_term" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "customer_events_search_term_length_check" CHECK ("search_term" IS NULL OR char_length("search_term") <= 100)
);
--> statement-breakpoint
ALTER TABLE "customer_profiles" ADD COLUMN "engagement_opt_out" boolean DEFAULT false NOT NULL;--> statement-breakpoint
CREATE INDEX "customer_measurement_profiles_customer_recorded_idx" ON "customer_measurement_profiles" ("customer_profile_id","recorded_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "customer_events_customer_created_idx" ON "customer_events" ("customer_profile_id","created_at");--> statement-breakpoint
CREATE INDEX "customer_events_product_idx" ON "customer_events" ("product_id");--> statement-breakpoint
CREATE INDEX "customer_events_occasion_idx" ON "customer_events" ("occasion_id");--> statement-breakpoint
CREATE INDEX "customer_events_category_idx" ON "customer_events" ("category_id");--> statement-breakpoint
ALTER TABLE "customer_measurement_profiles" ADD CONSTRAINT "customer_measurement_profiles_profile_id_fkey" FOREIGN KEY ("customer_profile_id") REFERENCES "customer_profiles"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "customer_events" ADD CONSTRAINT "customer_events_customer_profile_id_customer_profiles_id_fkey" FOREIGN KEY ("customer_profile_id") REFERENCES "customer_profiles"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "customer_events" ADD CONSTRAINT "customer_events_product_id_products_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "customer_events" ADD CONSTRAINT "customer_events_category_id_categories_id_fkey" FOREIGN KEY ("category_id") REFERENCES "categories"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "customer_events" ADD CONSTRAINT "customer_events_occasion_id_occasions_id_fkey" FOREIGN KEY ("occasion_id") REFERENCES "occasions"("id") ON DELETE SET NULL;