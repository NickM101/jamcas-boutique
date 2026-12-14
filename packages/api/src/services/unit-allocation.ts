import type { Database } from "@jamcas-boutique/db";
import { productVariants } from "@jamcas-boutique/db/schema/catalogue";
import { garmentUnits } from "@jamcas-boutique/db/schema/units";
import { and, asc, eq, inArray } from "drizzle-orm";

import { ServiceError } from "./errors";
import type { Transaction } from "./inventory";

export type GarmentUnitRow = typeof garmentUnits.$inferSelect;

/**
 * Shared garment-unit allocation primitives (U-007, U-008).
 *
 * Lock order across every flow is: business document row -> inventory rows
 * (variant-id order) -> garment unit rows (serial order). Availability is
 * always checked against the units themselves for SERIALIZED variants, and the
 * inventory projection is updated in the same transaction.
 */

export type TrackingMode =
	(typeof productVariants.$inferSelect)["trackingMode"];
export type QueryExecutor = Database | Transaction;

/** Tracking mode per variant id. Missing ids are simply absent. */
export async function trackingModesByVariant(
	executor: QueryExecutor,
	variantIds: string[],
): Promise<Map<string, TrackingMode>> {
	if (variantIds.length === 0) {
		return new Map();
	}
	const rows = await executor
		.select({
			id: productVariants.id,
			trackingMode: productVariants.trackingMode,
		})
		.from(productVariants)
		.where(inArray(productVariants.id, variantIds));
	return new Map(rows.map((row) => [row.id, row.trackingMode]));
}

/**
 * Lock up to `quantity` units of one variant at one branch in a given status,
 * oldest received first (`FOR UPDATE SKIP LOCKED`).
 *
 * SKIP LOCKED lets a concurrent allocation take different units instead of
 * waiting, while the ordered scan and the partial unique indexes keep a unit
 * from being handed to two holders. Throws CONFLICT when fewer units are
 * available than requested, so the caller's transaction rolls back.
 */
export async function lockAvailableUnits(
	tx: Transaction,
	input: {
		variantId: string;
		branchId: string;
		quantity: number;
		status?: GarmentUnitRow["status"];
		label?: string;
	},
): Promise<GarmentUnitRow[]> {
	const status = input.status ?? "IN_STOCK";
	const rows = await tx
		.select()
		.from(garmentUnits)
		.where(
			and(
				eq(garmentUnits.variantId, input.variantId),
				eq(garmentUnits.branchId, input.branchId),
				eq(garmentUnits.status, status),
			),
		)
		.orderBy(asc(garmentUnits.receivedAt), asc(garmentUnits.serial))
		.limit(input.quantity)
		.for("update", { skipLocked: true });

	if (rows.length < input.quantity) {
		throw new ServiceError(
			"CONFLICT",
			`Insufficient ${input.label ?? "serialized units"} (${status}) for variant ${input.variantId}: needed ${input.quantity}, found ${rows.length}`,
		);
	}
	return rows;
}

/**
 * Lock specific units by id, in id order. Used when units were chosen
 * explicitly (returns) or already linked to a document.
 */
export async function lockUnitsByIds(
	tx: Transaction,
	unitIds: string[],
): Promise<GarmentUnitRow[]> {
	if (unitIds.length === 0) {
		return [];
	}
	const rows = await tx
		.select()
		.from(garmentUnits)
		.where(inArray(garmentUnits.id, unitIds))
		.orderBy(asc(garmentUnits.id))
		.for("update");
	if (rows.length !== new Set(unitIds).size) {
		throw new ServiceError("NOT_FOUND", "One or more units were not found");
	}
	return rows;
}
