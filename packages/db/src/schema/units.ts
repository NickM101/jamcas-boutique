import { defineRelationsPart, sql } from "drizzle-orm";
import {
	check,
	index,
	pgEnum,
	pgTable,
	primaryKey,
	text,
	timestamp,
	uniqueIndex,
	uuid,
} from "drizzle-orm/pg-core";

import { branches } from "./branches";
import { productVariants } from "./catalogue";
import { primaryId, timestamps } from "./columns";
import { stockTransferItems } from "./inventory";
import { reservationAllocations } from "./reservations";
import { returnItems } from "./returns";
import { saleItems } from "./sales";

/**
 * Lifecycle of one physical garment (U-005). A unit is IN_STOCK at exactly one
 * branch until it is reserved, transferred, sold or written off as damaged.
 */
export const garmentUnitStatus = pgEnum("garment_unit_status", [
	"IN_STOCK",
	"RESERVED",
	"SOLD",
	"IN_TRANSFER",
	"DAMAGED",
]);

/**
 * One row per physical garment for SERIALIZED variants (U-001, U-005).
 *
 * `serial` is unique across the boutique and `manufacturer_code` is unique
 * when present (Postgres unique indexes allow many NULLs, U-003). The variant
 * and branch are restricted because a unit is part of their history.
 */
export const garmentUnits = pgTable(
	"garment_units",
	{
		id: primaryId(),
		variantId: uuid("variant_id")
			.notNull()
			.references(() => productVariants.id, { onDelete: "restrict" }),
		branchId: uuid("branch_id")
			.notNull()
			.references(() => branches.id, { onDelete: "restrict" }),
		serial: text("serial").notNull().unique(),
		manufacturerCode: text("manufacturer_code"),
		status: garmentUnitStatus("status").notNull().default("IN_STOCK"),
		receivedAt: timestamp("received_at", { withTimezone: true })
			.defaultNow()
			.notNull(),
		soldAt: timestamp("sold_at", { withTimezone: true }),
		notes: text("notes"),
		...timestamps(),
	},
	(table) => [
		index("garment_units_variant_branch_status_idx").on(
			table.variantId,
			table.branchId,
			table.status,
		),
		index("garment_units_branch_status_idx").on(table.branchId, table.status),
		index("garment_units_status_idx").on(table.status),
		check(
			"garment_units_serial_not_empty_check",
			sql`char_length(btrim(${table.serial})) > 0`,
		),
		uniqueIndex("garment_units_manufacturer_code_key").on(
			table.manufacturerCode,
		),
	],
);

/**
 * Link tables between a business document and the physical units it holds
 * (U-007). `released_at` ends a holder's claim without deleting the history,
 * so the same garment can be reserved, sold, returned or transferred again
 * later. The partial unique index on the unit (WHERE released_at IS NULL) is
 * the database guard that one garment can only be in one *active* holder of
 * that kind, so double allocation fails even under concurrency.
 *
 * `return_item_units` keeps no unit-level unique index: a unit may legitimately
 * come back through several returns over its life, and the return item row
 * already records the condition at each receipt.
 */
export const stockTransferItemUnits = pgTable(
	"stock_transfer_item_units",
	{
		transferItemId: uuid("transfer_item_id")
			.notNull()
			.references(() => stockTransferItems.id, { onDelete: "cascade" }),
		garmentUnitId: uuid("garment_unit_id")
			.notNull()
			.references(() => garmentUnits.id, { onDelete: "restrict" }),
		releasedAt: timestamp("released_at", { withTimezone: true }),
	},
	(table) => [
		primaryKey({ columns: [table.transferItemId, table.garmentUnitId] }),
		uniqueIndex("stock_transfer_item_units_active_unit_key")
			.on(table.garmentUnitId)
			.where(sql`${table.releasedAt} is null`),
	],
);

export const reservationAllocationUnits = pgTable(
	"reservation_allocation_units",
	{
		allocationId: uuid("allocation_id")
			.notNull()
			.references(() => reservationAllocations.id, { onDelete: "cascade" }),
		garmentUnitId: uuid("garment_unit_id")
			.notNull()
			.references(() => garmentUnits.id, { onDelete: "restrict" }),
		releasedAt: timestamp("released_at", { withTimezone: true }),
	},
	(table) => [
		primaryKey({ columns: [table.allocationId, table.garmentUnitId] }),
		uniqueIndex("reservation_allocation_units_active_unit_key")
			.on(table.garmentUnitId)
			.where(sql`${table.releasedAt} is null`),
	],
);

export const saleItemUnits = pgTable(
	"sale_item_units",
	{
		saleItemId: uuid("sale_item_id")
			.notNull()
			.references(() => saleItems.id, { onDelete: "cascade" }),
		garmentUnitId: uuid("garment_unit_id")
			.notNull()
			.references(() => garmentUnits.id, { onDelete: "restrict" }),
		releasedAt: timestamp("released_at", { withTimezone: true }),
	},
	(table) => [
		primaryKey({ columns: [table.saleItemId, table.garmentUnitId] }),
		uniqueIndex("sale_item_units_active_unit_key")
			.on(table.garmentUnitId)
			.where(sql`${table.releasedAt} is null`),
	],
);

export const returnItemUnits = pgTable(
	"return_item_units",
	{
		returnItemId: uuid("return_item_id")
			.notNull()
			.references(() => returnItems.id, { onDelete: "cascade" }),
		garmentUnitId: uuid("garment_unit_id")
			.notNull()
			.references(() => garmentUnits.id, { onDelete: "restrict" }),
		releasedAt: timestamp("released_at", { withTimezone: true }),
	},
	(table) => [
		primaryKey({ columns: [table.returnItemId, table.garmentUnitId] }),
	],
);

export const unitsRelations = defineRelationsPart(
	{
		garmentUnits,
		stockTransferItemUnits,
		reservationAllocationUnits,
		saleItemUnits,
		returnItemUnits,
		productVariants,
		branches,
		stockTransferItems,
		reservationAllocations,
		saleItems,
		returnItems,
	},
	(r) => ({
		garmentUnits: {
			variant: r.one.productVariants({
				from: r.garmentUnits.variantId,
				to: r.productVariants.id,
			}),
			branch: r.one.branches({
				from: r.garmentUnits.branchId,
				to: r.branches.id,
			}),
		},
		stockTransferItemUnits: {
			transferItem: r.one.stockTransferItems({
				from: r.stockTransferItemUnits.transferItemId,
				to: r.stockTransferItems.id,
			}),
			garmentUnit: r.one.garmentUnits({
				from: r.stockTransferItemUnits.garmentUnitId,
				to: r.garmentUnits.id,
			}),
		},
		reservationAllocationUnits: {
			allocation: r.one.reservationAllocations({
				from: r.reservationAllocationUnits.allocationId,
				to: r.reservationAllocations.id,
			}),
			garmentUnit: r.one.garmentUnits({
				from: r.reservationAllocationUnits.garmentUnitId,
				to: r.garmentUnits.id,
			}),
		},
		saleItemUnits: {
			saleItem: r.one.saleItems({
				from: r.saleItemUnits.saleItemId,
				to: r.saleItems.id,
			}),
			garmentUnit: r.one.garmentUnits({
				from: r.saleItemUnits.garmentUnitId,
				to: r.garmentUnits.id,
			}),
		},
		returnItemUnits: {
			returnItem: r.one.returnItems({
				from: r.returnItemUnits.returnItemId,
				to: r.returnItems.id,
			}),
			garmentUnit: r.one.garmentUnits({
				from: r.returnItemUnits.garmentUnitId,
				to: r.garmentUnits.id,
			}),
		},
	}),
);
