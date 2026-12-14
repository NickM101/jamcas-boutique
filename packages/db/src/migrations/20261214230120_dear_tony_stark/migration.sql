ALTER TABLE "reservation_allocation_units" DROP CONSTRAINT "reservation_allocation_units_garment_unit_key";--> statement-breakpoint
ALTER TABLE "return_item_units" DROP CONSTRAINT "return_item_units_garment_unit_key";--> statement-breakpoint
ALTER TABLE "sale_item_units" DROP CONSTRAINT "sale_item_units_garment_unit_key";--> statement-breakpoint
ALTER TABLE "stock_transfer_item_units" DROP CONSTRAINT "stock_transfer_item_units_garment_unit_key";--> statement-breakpoint
ALTER TABLE "reservation_allocation_units" ADD COLUMN "released_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "return_item_units" ADD COLUMN "released_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "sale_item_units" ADD COLUMN "released_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "stock_transfer_item_units" ADD COLUMN "released_at" timestamp with time zone;--> statement-breakpoint
CREATE UNIQUE INDEX "reservation_allocation_units_active_unit_key" ON "reservation_allocation_units" ("garment_unit_id") WHERE "released_at" is null;--> statement-breakpoint
CREATE UNIQUE INDEX "sale_item_units_active_unit_key" ON "sale_item_units" ("garment_unit_id") WHERE "released_at" is null;--> statement-breakpoint
CREATE UNIQUE INDEX "stock_transfer_item_units_active_unit_key" ON "stock_transfer_item_units" ("garment_unit_id") WHERE "released_at" is null;