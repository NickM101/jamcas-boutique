CREATE TABLE "stock_notification_requests" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"product_id" uuid NOT NULL,
	"size" text NOT NULL,
	"phone" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "stock_notification_requests_size_check" CHECK (char_length("size") between 1 and 20),
	CONSTRAINT "stock_notification_requests_phone_check" CHECK ("phone" ~ '^\+?[0-9]{7,15}$')
);
--> statement-breakpoint
CREATE UNIQUE INDEX "stock_notification_requests_product_size_phone_key" ON "stock_notification_requests" ("product_id","size","phone");--> statement-breakpoint
ALTER TABLE "stock_notification_requests" ADD CONSTRAINT "stock_notification_requests_product_id_products_id_fkey" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE CASCADE;