CREATE TYPE "tracking_mode" AS ENUM('QUANTITY', 'SERIALIZED');--> statement-breakpoint
CREATE TYPE "garment_unit_status" AS ENUM('IN_STOCK', 'RESERVED', 'SOLD', 'IN_TRANSFER', 'DAMAGED');--> statement-breakpoint
CREATE TABLE "garment_units" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"variant_id" uuid NOT NULL,
	"branch_id" uuid NOT NULL,
	"serial" text NOT NULL UNIQUE,
	"manufacturer_code" text,
	"status" "garment_unit_status" DEFAULT 'IN_STOCK'::"garment_unit_status" NOT NULL,
	"received_at" timestamp with time zone DEFAULT now() NOT NULL,
	"sold_at" timestamp with time zone,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "garment_units_serial_not_empty_check" CHECK (char_length(btrim("serial")) > 0)
);
--> statement-breakpoint
CREATE TABLE "reservation_allocation_units" (
	"allocation_id" uuid,
	"garment_unit_id" uuid CONSTRAINT "reservation_allocation_units_garment_unit_key" UNIQUE,
	CONSTRAINT "reservation_allocation_units_pkey" PRIMARY KEY("allocation_id","garment_unit_id")
);
--> statement-breakpoint
CREATE TABLE "return_item_units" (
	"return_item_id" uuid,
	"garment_unit_id" uuid CONSTRAINT "return_item_units_garment_unit_key" UNIQUE,
	CONSTRAINT "return_item_units_pkey" PRIMARY KEY("return_item_id","garment_unit_id")
);
--> statement-breakpoint
CREATE TABLE "sale_item_units" (
	"sale_item_id" uuid,
	"garment_unit_id" uuid CONSTRAINT "sale_item_units_garment_unit_key" UNIQUE,
	CONSTRAINT "sale_item_units_pkey" PRIMARY KEY("sale_item_id","garment_unit_id")
);
--> statement-breakpoint
CREATE TABLE "stock_transfer_item_units" (
	"transfer_item_id" uuid,
	"garment_unit_id" uuid CONSTRAINT "stock_transfer_item_units_garment_unit_key" UNIQUE,
	CONSTRAINT "stock_transfer_item_units_pkey" PRIMARY KEY("transfer_item_id","garment_unit_id")
);
--> statement-breakpoint
ALTER TABLE "product_variants" ADD COLUMN "tracking_mode" "tracking_mode" DEFAULT 'QUANTITY'::"tracking_mode" NOT NULL;--> statement-breakpoint
ALTER TABLE "product_variants" ADD COLUMN "next_unit_sequence" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
CREATE INDEX "garment_units_variant_branch_status_idx" ON "garment_units" ("variant_id","branch_id","status");--> statement-breakpoint
CREATE INDEX "garment_units_branch_status_idx" ON "garment_units" ("branch_id","status");--> statement-breakpoint
CREATE INDEX "garment_units_status_idx" ON "garment_units" ("status");--> statement-breakpoint
CREATE UNIQUE INDEX "garment_units_manufacturer_code_key" ON "garment_units" ("manufacturer_code");--> statement-breakpoint
ALTER TABLE "garment_units" ADD CONSTRAINT "garment_units_variant_id_product_variants_id_fkey" FOREIGN KEY ("variant_id") REFERENCES "product_variants"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "garment_units" ADD CONSTRAINT "garment_units_branch_id_branches_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "reservation_allocation_units" ADD CONSTRAINT "reservation_allocation_units_n6I8M6kDPz9n_fkey" FOREIGN KEY ("allocation_id") REFERENCES "reservation_allocations"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "reservation_allocation_units" ADD CONSTRAINT "reservation_allocation_units_ZCcK7ADhRgKS_fkey" FOREIGN KEY ("garment_unit_id") REFERENCES "garment_units"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "return_item_units" ADD CONSTRAINT "return_item_units_return_item_id_return_items_id_fkey" FOREIGN KEY ("return_item_id") REFERENCES "return_items"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "return_item_units" ADD CONSTRAINT "return_item_units_garment_unit_id_garment_units_id_fkey" FOREIGN KEY ("garment_unit_id") REFERENCES "garment_units"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "sale_item_units" ADD CONSTRAINT "sale_item_units_sale_item_id_sale_items_id_fkey" FOREIGN KEY ("sale_item_id") REFERENCES "sale_items"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "sale_item_units" ADD CONSTRAINT "sale_item_units_garment_unit_id_garment_units_id_fkey" FOREIGN KEY ("garment_unit_id") REFERENCES "garment_units"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "stock_transfer_item_units" ADD CONSTRAINT "stock_transfer_item_units_o4rtz9Y1Uz0g_fkey" FOREIGN KEY ("transfer_item_id") REFERENCES "stock_transfer_items"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "stock_transfer_item_units" ADD CONSTRAINT "stock_transfer_item_units_garment_unit_id_garment_units_id_fkey" FOREIGN KEY ("garment_unit_id") REFERENCES "garment_units"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "product_variants" ADD CONSTRAINT "product_variants_next_unit_sequence_check" CHECK ("next_unit_sequence" > 0);