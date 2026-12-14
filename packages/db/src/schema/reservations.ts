import { defineRelationsPart, sql } from "drizzle-orm";
import {
	check,
	index,
	integer,
	pgEnum,
	pgTable,
	text,
	timestamp,
	unique,
	uuid,
} from "drizzle-orm/pg-core";

import { user } from "./auth";
import { branches } from "./branches";
import { productVariants } from "./catalogue";
import { primaryId, timestamps } from "./columns";
import { customerProfiles } from "./customers";
import { inventory } from "./inventory";

/** Fitting appointment lifecycle. */
export const appointmentStatus = pgEnum("appointment_status", [
	"SCHEDULED",
	"COMPLETED",
	"CANCELLED",
	"NO_SHOW",
]);

/** Reservation lifecycle (FR-08, R-006). */
export const reservationStatus = pgEnum("reservation_status", [
	"PENDING",
	"CONFIRMED",
	"READY",
	"COMPLETED",
	"CANCELLED",
	"EXPIRED",
	"NO_SHOW",
]);

/** Per-item allocation lifecycle: held, released, or consumed by a sale. */
export const reservationItemStatus = pgEnum("reservation_item_status", [
	"ALLOCATED",
	"RELEASED",
	"CONSUMED",
]);

/**
 * Fitting appointment at a branch (R-001).
 *
 * Overlap capacity is enforced transactionally in the API layer with a branch
 * advisory lock; the database guarantees a valid time range and a fast
 * branch/time lookup.
 */
export const appointments = pgTable(
	"appointments",
	{
		id: primaryId(),
		branchId: uuid("branch_id")
			.notNull()
			.references(() => branches.id, { onDelete: "restrict" }),
		customerProfileId: uuid("customer_profile_id")
			.notNull()
			.references(() => customerProfiles.id, { onDelete: "restrict" }),
		startAt: timestamp("start_at", { withTimezone: true }).notNull(),
		endAt: timestamp("end_at", { withTimezone: true }).notNull(),
		status: appointmentStatus("status").notNull().default("SCHEDULED"),
		...timestamps(),
	},
	(table) => [
		check(
			"appointments_end_after_start_check",
			sql`${table.endAt} > ${table.startAt}`,
		),
		index("appointments_branch_start_idx").on(table.branchId, table.startAt),
		index("appointments_customer_profile_idx").on(table.customerProfileId),
	],
);

/**
 * Customer reservation (FR-07, R-003, R-005, R-006).
 *
 * `reference` is the customer-facing code. `appointment_id` is unique because
 * an appointment holds at most one reservation. `expires_at` is the stock-hold
 * deadline; it is nullable until the expiry policy resolves to a timestamp.
 */
export const reservations = pgTable(
	"reservations",
	{
		id: primaryId(),
		reference: text("reference").notNull().unique(),
		appointmentId: uuid("appointment_id")
			.notNull()
			.unique()
			.references(() => appointments.id, { onDelete: "restrict" }),
		customerProfileId: uuid("customer_profile_id")
			.notNull()
			.references(() => customerProfiles.id, { onDelete: "restrict" }),
		status: reservationStatus("status").notNull().default("CONFIRMED"),
		expiresAt: timestamp("expires_at", { withTimezone: true }),
		notes: text("notes"),
		createdByUserId: text("created_by_user_id").references(() => user.id, {
			onDelete: "set null",
		}),
		...timestamps(),
	},
	(table) => [
		index("reservations_status_expires_idx").on(table.status, table.expiresAt),
		index("reservations_customer_profile_idx").on(table.customerProfileId),
	],
);

/** Variant-level reservation lines. One line per variant per reservation. */
export const reservationItems = pgTable(
	"reservation_items",
	{
		id: primaryId(),
		reservationId: uuid("reservation_id")
			.notNull()
			.references(() => reservations.id, { onDelete: "cascade" }),
		variantId: uuid("variant_id")
			.notNull()
			.references(() => productVariants.id, { onDelete: "restrict" }),
		quantity: integer("quantity").notNull(),
		status: reservationItemStatus("status").notNull().default("ALLOCATED"),
	},
	(table) => [
		unique("reservation_items_reservation_variant_key").on(
			table.reservationId,
			table.variantId,
		),
		check(
			"reservation_items_quantity_positive_check",
			sql`${table.quantity} > 0`,
		),
		index("reservation_items_variant_idx").on(table.variantId),
	],
);

/**
 * Stock held for a reservation item, per inventory row (P-002).
 *
 * `inventory.quantity_reserved` is the projection; these rows are the ledger
 * that explains it. `released_at` marks a released hold without deleting it.
 */
export const reservationAllocations = pgTable(
	"reservation_allocations",
	{
		id: primaryId(),
		reservationItemId: uuid("reservation_item_id")
			.notNull()
			.references(() => reservationItems.id, { onDelete: "cascade" }),
		inventoryId: uuid("inventory_id")
			.notNull()
			.references(() => inventory.id, { onDelete: "restrict" }),
		quantity: integer("quantity").notNull(),
		releasedAt: timestamp("released_at", { withTimezone: true }),
	},
	(table) => [
		unique("reservation_allocations_item_inventory_key").on(
			table.reservationItemId,
			table.inventoryId,
		),
		check(
			"reservation_allocations_quantity_positive_check",
			sql`${table.quantity} > 0`,
		),
		index("reservation_allocations_inventory_idx").on(table.inventoryId),
	],
);

/**
 * Append-only reservation audit trail (R-002).
 *
 * Corrections are recorded as new rows; a trigger rejects UPDATE and DELETE
 * (see the append-only migration).
 */
export const reservationStatusHistory = pgTable(
	"reservation_status_history",
	{
		id: primaryId(),
		reservationId: uuid("reservation_id")
			.notNull()
			.references(() => reservations.id, { onDelete: "cascade" }),
		fromStatus: reservationStatus("from_status"),
		toStatus: reservationStatus("to_status").notNull(),
		actorUserId: text("actor_user_id").references(() => user.id, {
			onDelete: "set null",
		}),
		reason: text("reason"),
		createdAt: timestamp("created_at", { withTimezone: true })
			.defaultNow()
			.notNull(),
	},
	(table) => [
		check(
			"reservation_status_history_transition_check",
			sql`${table.fromStatus} IS DISTINCT FROM ${table.toStatus}`,
		),
		index("reservation_status_history_reservation_created_idx").on(
			table.reservationId,
			table.createdAt,
		),
	],
);

export const reservationsRelations = defineRelationsPart(
	{
		appointments,
		reservations,
		reservationItems,
		reservationAllocations,
		reservationStatusHistory,
		branches,
		customerProfiles,
		productVariants,
		inventory,
		user,
	},
	(r) => ({
		appointments: {
			branch: r.one.branches({
				from: r.appointments.branchId,
				to: r.branches.id,
			}),
			customerProfile: r.one.customerProfiles({
				from: r.appointments.customerProfileId,
				to: r.customerProfiles.id,
			}),
			reservation: r.one.reservations({
				from: r.appointments.id,
				to: r.reservations.appointmentId,
			}),
		},
		reservations: {
			appointment: r.one.appointments({
				from: r.reservations.appointmentId,
				to: r.appointments.id,
			}),
			customerProfile: r.one.customerProfiles({
				from: r.reservations.customerProfileId,
				to: r.customerProfiles.id,
			}),
			createdByUser: r.one.user({
				from: r.reservations.createdByUserId,
				to: r.user.id,
			}),
			items: r.many.reservationItems({
				from: r.reservations.id,
				to: r.reservationItems.reservationId,
			}),
			statusHistory: r.many.reservationStatusHistory({
				from: r.reservations.id,
				to: r.reservationStatusHistory.reservationId,
			}),
		},
		reservationItems: {
			reservation: r.one.reservations({
				from: r.reservationItems.reservationId,
				to: r.reservations.id,
			}),
			variant: r.one.productVariants({
				from: r.reservationItems.variantId,
				to: r.productVariants.id,
			}),
			allocations: r.many.reservationAllocations({
				from: r.reservationItems.id,
				to: r.reservationAllocations.reservationItemId,
			}),
		},
		reservationAllocations: {
			reservationItem: r.one.reservationItems({
				from: r.reservationAllocations.reservationItemId,
				to: r.reservationItems.id,
			}),
			inventory: r.one.inventory({
				from: r.reservationAllocations.inventoryId,
				to: r.inventory.id,
			}),
		},
		reservationStatusHistory: {
			reservation: r.one.reservations({
				from: r.reservationStatusHistory.reservationId,
				to: r.reservations.id,
			}),
			actor: r.one.user({
				from: r.reservationStatusHistory.actorUserId,
				to: r.user.id,
			}),
		},
	}),
);
