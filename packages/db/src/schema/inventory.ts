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
import { nonNegativeCheck, primaryId, quantity, timestamps } from "./columns";

/**
 * Physical stock movements. Every inventory change writes one of these
 * (P-004, P-006); the table is append-only.
 */
export const stockMovementType = pgEnum("stock_movement_type", [
	"RECEIPT",
	"SALE",
	"TRANSFER_OUT",
	"TRANSFER_IN",
	"ADJUSTMENT",
]);

/** Single-receipt transfer lifecycle (P-008). */
export const stockTransferStatus = pgEnum("stock_transfer_status", [
	"PENDING",
	"DISPATCHED",
	"RECEIVED",
	"CANCELLED",
]);

/**
 * Quantity-based stock projection per variant + branch (P-002).
 * `quantity_reserved` is only updated inside allocation/release transactions.
 */
export const inventory = pgTable(
	"inventory",
	{
		id: primaryId(),
		variantId: uuid("variant_id")
			.notNull()
			.references(() => productVariants.id, { onDelete: "restrict" }),
		branchId: uuid("branch_id")
			.notNull()
			.references(() => branches.id, { onDelete: "restrict" }),
		quantityOnHand: quantity("quantity_on_hand"),
		quantityReserved: quantity("quantity_reserved"),
		reorderLevel: quantity("reorder_level"),
		...timestamps(),
	},
	(table) => [
		unique("inventory_variant_branch_key").on(table.variantId, table.branchId),
		index("inventory_branch_idx").on(table.branchId),
		nonNegativeCheck("inventory_quantity_on_hand_check", table.quantityOnHand),
		nonNegativeCheck(
			"inventory_quantity_reserved_check",
			table.quantityReserved,
		),
		nonNegativeCheck("inventory_reorder_level_check", table.reorderLevel),
		check(
			"inventory_reserved_lte_on_hand_check",
			sql`${table.quantityReserved} <= ${table.quantityOnHand}`,
		),
	],
);

export const stockMovements = pgTable(
	"stock_movements",
	{
		id: primaryId(),
		variantId: uuid("variant_id")
			.notNull()
			.references(() => productVariants.id, { onDelete: "restrict" }),
		branchId: uuid("branch_id")
			.notNull()
			.references(() => branches.id, { onDelete: "restrict" }),
		quantityDelta: integer("quantity_delta").notNull(),
		movementType: stockMovementType("movement_type").notNull(),
		reasonCode: text("reason_code"),
		referenceType: text("reference_type"),
		referenceId: text("reference_id"),
		actorUserId: text("actor_user_id").references(() => user.id, {
			onDelete: "set null",
		}),
		note: text("note"),
		createdAt: timestamp("created_at", { withTimezone: true })
			.defaultNow()
			.notNull(),
	},
	(table) => [
		check(
			"stock_movements_quantity_delta_nonzero_check",
			sql`${table.quantityDelta} <> 0`,
		),
		index("stock_movements_variant_branch_created_idx").on(
			table.variantId,
			table.branchId,
			table.createdAt,
		),
		index("stock_movements_created_idx").on(table.createdAt),
		index("stock_movements_reference_idx").on(
			table.referenceType,
			table.referenceId,
		),
	],
);

export const stockTransfers = pgTable(
	"stock_transfers",
	{
		id: primaryId(),
		reference: text("reference").notNull().unique(),
		fromBranchId: uuid("from_branch_id")
			.notNull()
			.references(() => branches.id, { onDelete: "restrict" }),
		toBranchId: uuid("to_branch_id")
			.notNull()
			.references(() => branches.id, { onDelete: "restrict" }),
		status: stockTransferStatus("status").notNull().default("PENDING"),
		requestedBy: text("requested_by").references(() => user.id, {
			onDelete: "set null",
		}),
		dispatchedAt: timestamp("dispatched_at", { withTimezone: true }),
		receivedAt: timestamp("received_at", { withTimezone: true }),
		cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
		...timestamps(),
	},
	(table) => [
		check(
			"stock_transfers_distinct_branches_check",
			sql`${table.fromBranchId} <> ${table.toBranchId}`,
		),
		index("stock_transfers_status_idx").on(table.status),
		index("stock_transfers_from_branch_idx").on(table.fromBranchId),
		index("stock_transfers_to_branch_idx").on(table.toBranchId),
	],
);

export const stockTransferItems = pgTable(
	"stock_transfer_items",
	{
		id: primaryId(),
		transferId: uuid("transfer_id")
			.notNull()
			.references(() => stockTransfers.id, { onDelete: "cascade" }),
		variantId: uuid("variant_id")
			.notNull()
			.references(() => productVariants.id, { onDelete: "restrict" }),
		quantity: integer("quantity").notNull(),
	},
	(table) => [
		unique("stock_transfer_items_transfer_variant_key").on(
			table.transferId,
			table.variantId,
		),
		check(
			"stock_transfer_items_quantity_positive_check",
			sql`${table.quantity} > 0`,
		),
		index("stock_transfer_items_variant_idx").on(table.variantId),
	],
);

export const inventoryRelations = defineRelationsPart(
	{
		inventory,
		stockMovements,
		stockTransfers,
		stockTransferItems,
		branches,
		productVariants,
		user,
	},
	(r) => ({
		inventory: {
			variant: r.one.productVariants({
				from: r.inventory.variantId,
				to: r.productVariants.id,
			}),
			branch: r.one.branches({
				from: r.inventory.branchId,
				to: r.branches.id,
			}),
		},
		stockMovements: {
			variant: r.one.productVariants({
				from: r.stockMovements.variantId,
				to: r.productVariants.id,
			}),
			branch: r.one.branches({
				from: r.stockMovements.branchId,
				to: r.branches.id,
			}),
			actor: r.one.user({
				from: r.stockMovements.actorUserId,
				to: r.user.id,
			}),
		},
		stockTransfers: {
			fromBranch: r.one.branches({
				from: r.stockTransfers.fromBranchId,
				to: r.branches.id,
			}),
			toBranch: r.one.branches({
				from: r.stockTransfers.toBranchId,
				to: r.branches.id,
			}),
			requestedByUser: r.one.user({
				from: r.stockTransfers.requestedBy,
				to: r.user.id,
			}),
			items: r.many.stockTransferItems({
				from: r.stockTransfers.id,
				to: r.stockTransferItems.transferId,
			}),
		},
		stockTransferItems: {
			transfer: r.one.stockTransfers({
				from: r.stockTransferItems.transferId,
				to: r.stockTransfers.id,
			}),
			variant: r.one.productVariants({
				from: r.stockTransferItems.variantId,
				to: r.productVariants.id,
			}),
		},
	}),
);
