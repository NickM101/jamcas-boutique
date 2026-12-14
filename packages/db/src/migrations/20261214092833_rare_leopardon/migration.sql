CREATE TYPE "appointment_status" AS ENUM('SCHEDULED', 'COMPLETED', 'CANCELLED', 'NO_SHOW');--> statement-breakpoint
CREATE TYPE "reservation_item_status" AS ENUM('ALLOCATED', 'RELEASED', 'CONSUMED');--> statement-breakpoint
CREATE TYPE "reservation_status" AS ENUM('PENDING', 'CONFIRMED', 'READY', 'COMPLETED', 'CANCELLED', 'EXPIRED', 'NO_SHOW');--> statement-breakpoint
CREATE TABLE "branch_settings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"branch_id" uuid NOT NULL CONSTRAINT "branch_settings_branch_id_key" UNIQUE,
	"timezone" text DEFAULT 'Africa/Nairobi' NOT NULL,
	"opening_time" time DEFAULT '09:00' NOT NULL,
	"closing_time" time DEFAULT '18:00' NOT NULL,
	"closed_weekdays" integer[] DEFAULT '{0}'::integer[] NOT NULL,
	"appointment_slot_minutes" integer DEFAULT 45 NOT NULL,
	"fitting_capacity" integer DEFAULT 2 NOT NULL,
	"hold_grace_minutes" integer DEFAULT 30 NOT NULL,
	"pending_expiry_hours" integer DEFAULT 24 NOT NULL,
	"requires_reservation_confirmation" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "branch_settings_appointment_slot_minutes_check" CHECK ("appointment_slot_minutes" > 0),
	CONSTRAINT "branch_settings_fitting_capacity_check" CHECK ("fitting_capacity" > 0),
	CONSTRAINT "branch_settings_opening_before_closing_check" CHECK ("opening_time" < "closing_time"),
	CONSTRAINT "branch_settings_hold_grace_minutes_check" CHECK ("hold_grace_minutes" >= 0),
	CONSTRAINT "branch_settings_pending_expiry_hours_check" CHECK ("pending_expiry_hours" > 0),
	CONSTRAINT "branch_settings_closed_weekdays_check" CHECK ("closed_weekdays" <@ '{0,1,2,3,4,5,6}'::integer[])
);
--> statement-breakpoint
CREATE TABLE "customer_profiles" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"user_id" text NOT NULL UNIQUE,
	"full_name" text,
	"phone" text,
	"notes" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "appointments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"branch_id" uuid NOT NULL,
	"customer_profile_id" uuid NOT NULL,
	"start_at" timestamp with time zone NOT NULL,
	"end_at" timestamp with time zone NOT NULL,
	"status" "appointment_status" DEFAULT 'SCHEDULED'::"appointment_status" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "appointments_end_after_start_check" CHECK ("end_at" > "start_at")
);
--> statement-breakpoint
CREATE TABLE "reservation_allocations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"reservation_item_id" uuid NOT NULL,
	"inventory_id" uuid NOT NULL,
	"quantity" integer NOT NULL,
	"released_at" timestamp with time zone,
	CONSTRAINT "reservation_allocations_item_inventory_key" UNIQUE("reservation_item_id","inventory_id"),
	CONSTRAINT "reservation_allocations_quantity_positive_check" CHECK ("quantity" > 0)
);
--> statement-breakpoint
CREATE TABLE "reservation_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"reservation_id" uuid NOT NULL,
	"variant_id" uuid NOT NULL,
	"quantity" integer NOT NULL,
	"status" "reservation_item_status" DEFAULT 'ALLOCATED'::"reservation_item_status" NOT NULL,
	CONSTRAINT "reservation_items_reservation_variant_key" UNIQUE("reservation_id","variant_id"),
	CONSTRAINT "reservation_items_quantity_positive_check" CHECK ("quantity" > 0)
);
--> statement-breakpoint
CREATE TABLE "reservation_status_history" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"reservation_id" uuid NOT NULL,
	"from_status" "reservation_status",
	"to_status" "reservation_status" NOT NULL,
	"actor_user_id" text,
	"reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "reservation_status_history_transition_check" CHECK ("from_status" IS DISTINCT FROM "to_status")
);
--> statement-breakpoint
CREATE TABLE "reservations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"reference" text NOT NULL UNIQUE,
	"appointment_id" uuid NOT NULL UNIQUE,
	"customer_profile_id" uuid NOT NULL,
	"status" "reservation_status" DEFAULT 'CONFIRMED'::"reservation_status" NOT NULL,
	"expires_at" timestamp with time zone,
	"notes" text,
	"created_by_user_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX "appointments_branch_start_idx" ON "appointments" ("branch_id","start_at");--> statement-breakpoint
CREATE INDEX "appointments_customer_profile_idx" ON "appointments" ("customer_profile_id");--> statement-breakpoint
CREATE INDEX "reservation_allocations_inventory_idx" ON "reservation_allocations" ("inventory_id");--> statement-breakpoint
CREATE INDEX "reservation_items_variant_idx" ON "reservation_items" ("variant_id");--> statement-breakpoint
CREATE INDEX "reservation_status_history_reservation_created_idx" ON "reservation_status_history" ("reservation_id","created_at");--> statement-breakpoint
CREATE INDEX "reservations_status_expires_idx" ON "reservations" ("status","expires_at");--> statement-breakpoint
CREATE INDEX "reservations_customer_profile_idx" ON "reservations" ("customer_profile_id");--> statement-breakpoint
ALTER TABLE "branch_settings" ADD CONSTRAINT "branch_settings_branch_id_branches_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "customer_profiles" ADD CONSTRAINT "customer_profiles_user_id_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_branch_id_branches_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_customer_profile_id_customer_profiles_id_fkey" FOREIGN KEY ("customer_profile_id") REFERENCES "customer_profiles"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "reservation_allocations" ADD CONSTRAINT "reservation_allocations_MkFNvTh7mQqB_fkey" FOREIGN KEY ("reservation_item_id") REFERENCES "reservation_items"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "reservation_allocations" ADD CONSTRAINT "reservation_allocations_inventory_id_inventory_id_fkey" FOREIGN KEY ("inventory_id") REFERENCES "inventory"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "reservation_items" ADD CONSTRAINT "reservation_items_reservation_id_reservations_id_fkey" FOREIGN KEY ("reservation_id") REFERENCES "reservations"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "reservation_items" ADD CONSTRAINT "reservation_items_variant_id_product_variants_id_fkey" FOREIGN KEY ("variant_id") REFERENCES "product_variants"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "reservation_status_history" ADD CONSTRAINT "reservation_status_history_reservation_id_reservations_id_fkey" FOREIGN KEY ("reservation_id") REFERENCES "reservations"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "reservation_status_history" ADD CONSTRAINT "reservation_status_history_actor_user_id_user_id_fkey" FOREIGN KEY ("actor_user_id") REFERENCES "user"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "reservations" ADD CONSTRAINT "reservations_appointment_id_appointments_id_fkey" FOREIGN KEY ("appointment_id") REFERENCES "appointments"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "reservations" ADD CONSTRAINT "reservations_customer_profile_id_customer_profiles_id_fkey" FOREIGN KEY ("customer_profile_id") REFERENCES "customer_profiles"("id") ON DELETE RESTRICT;--> statement-breakpoint
ALTER TABLE "reservations" ADD CONSTRAINT "reservations_created_by_user_id_user_id_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "user"("id") ON DELETE SET NULL;