import type { Database } from "@jamcas-boutique/db";
import { branches } from "@jamcas-boutique/db/schema/branches";
import {
	products,
	productVariants,
} from "@jamcas-boutique/db/schema/catalogue";
import {
	inventory,
	stockMovements,
} from "@jamcas-boutique/db/schema/inventory";
import { garmentUnits } from "@jamcas-boutique/db/schema/units";
import {
	and,
	asc,
	count,
	desc,
	eq,
	ilike,
	inArray,
	notInArray,
	or,
	type SQL,
	sql,
} from "drizzle-orm";

import { recordAudit } from "./admin/audit";
import { isUniqueViolation, likePattern } from "./admin/shared";
import { ServiceError } from "./errors";
import type { Transaction } from "./inventory";

/**
 * Serialized garment units (U-001..U-008): receipt, damage write-off and
 * tracking-mode changes. Reservation, sale and return allocation of units is
 * wired in a later slice; the link tables already exist.
 *
 * Concurrency policy: the variant row is locked while unit serials are
 * generated, so `next_unit_sequence` can never hand the same serial to two
 * receipts. The inventory projection is updated under the same transaction.
 */

export type GarmentUnitRow = typeof garmentUnits.$inferSelect;
export type GarmentUnitStatus = GarmentUnitRow["status"];
export type TrackingMode =
	(typeof productVariants.$inferSelect)["trackingMode"];

export type ReceiveUnitsInput = {
	variantId: string;
	branchId: string;
	quantity: number;
	/** Explicit serials; when omitted they are generated from the SKU. */
	serials?: string[];
	/** Optional manufacturer codes, one per unit (null/blank means none). */
	manufacturerCodes?: (string | null)[];
	actorUserId: string;
	reference: string;
	note?: string | null;
};

export type ReceiveUnitsResult = {
	units: GarmentUnitRow[];
	inventory: typeof inventory.$inferSelect;
};

export type DamageUnitInput = {
	unitId: string;
	reason: string;
	actorUserId: string;
};

export type ListUnitsInput = {
	branchId?: string;
	/** Branch scope resolved from the caller's roles when no branch is given. */
	branchIds?: "all" | string[];
	variantId?: string;
	status?: GarmentUnitStatus;
	search?: string;
	limit: number;
	offset: number;
};

export type SetTrackingModeInput = {
	variantId: string;
	mode: TrackingMode;
	actorUserId: string;
};

/** Lock a variant row; also serialises tracking-mode changes and receipts. */
async function lockVariant(tx: Transaction, variantId: string) {
	const [variant] = await tx
		.select()
		.from(productVariants)
		.where(eq(productVariants.id, variantId))
		.for("update");
	if (!variant) {
		throw new ServiceError("NOT_FOUND", "Variant not found");
	}
	return variant;
}

async function assertBranch(tx: Transaction, branchId: string) {
	const [branch] = await tx
		.select({ id: branches.id })
		.from(branches)
		.where(eq(branches.id, branchId));
	if (!branch) {
		throw new ServiceError("NOT_FOUND", "Branch not found");
	}
}

/**
 * Lock the variant/branch inventory row, creating it when the variant has
 * never been stocked there. Kept local so this module never imports the
 * inventory service (which imports it back for serialized receipts).
 */
async function lockInventoryRow(
	tx: Transaction,
	variantId: string,
	branchId: string,
) {
	await tx
		.insert(inventory)
		.values({ variantId, branchId })
		.onConflictDoNothing();

	const [row] = await tx
		.select()
		.from(inventory)
		.where(
			and(eq(inventory.variantId, variantId), eq(inventory.branchId, branchId)),
		)
		.for("update");

	if (!row) {
		throw new ServiceError("NOT_FOUND", "Inventory row not found");
	}
	return row;
}

/**
 * Receive physical units for a SERIALIZED variant.
 *
 * Serials are either supplied (trimmed, unique, exactly one per unit) or
 * generated as `<SKU>-<six-digit sequence>` from the locked
 * `product_variants.next_unit_sequence` (U-003, U-006). The sequence always
 * advances by the received quantity, so a later generated serial cannot reuse
 * a number even when explicit serials were supplied.
 *
 * Writes one aggregate RECEIPT stock movement for the receipt (quantityDelta =
 * quantity) rather than one movement per unit; the units themselves are the
 * per-item audit trail. Callers must run inside a transaction.
 */
export async function receiveUnits(
	tx: Transaction,
	input: ReceiveUnitsInput,
): Promise<ReceiveUnitsResult> {
	if (!Number.isInteger(input.quantity) || input.quantity <= 0) {
		throw new ServiceError(
			"BAD_REQUEST",
			"Quantity must be a positive integer",
		);
	}
	if (!input.reference.trim()) {
		throw new ServiceError("BAD_REQUEST", "An external reference is required");
	}

	const variant = await lockVariant(tx, input.variantId);
	if (variant.trackingMode !== "SERIALIZED") {
		throw new ServiceError(
			"BAD_REQUEST",
			"Individual units can only be received for serialized variants",
		);
	}
	await assertBranch(tx, input.branchId);

	if (input.serials && input.serials.length !== input.quantity) {
		throw new ServiceError(
			"BAD_REQUEST",
			"Provide exactly one serial per unit",
		);
	}
	const suppliedSerials = input.serials?.map((serial) => serial.trim());
	if (suppliedSerials?.some((serial) => serial.length === 0)) {
		throw new ServiceError("BAD_REQUEST", "Serials must not be blank");
	}
	if (
		suppliedSerials &&
		new Set(suppliedSerials).size !== suppliedSerials.length
	) {
		throw new ServiceError("BAD_REQUEST", "Serials must be unique");
	}

	if (
		input.manufacturerCodes &&
		input.manufacturerCodes.length !== input.quantity
	) {
		throw new ServiceError(
			"BAD_REQUEST",
			"Provide exactly one manufacturer code per unit (null for none)",
		);
	}
	const manufacturerCodes: (string | null)[] = input.manufacturerCodes
		? input.manufacturerCodes.map((code) => code?.trim() || null)
		: Array.from({ length: input.quantity }, () => null);
	const presentCodes = manufacturerCodes.filter(
		(code): code is string => code !== null,
	);
	if (new Set(presentCodes).size !== presentCodes.length) {
		throw new ServiceError("BAD_REQUEST", "Manufacturer codes must be unique");
	}

	const serials =
		suppliedSerials ??
		Array.from(
			{ length: input.quantity },
			(_, index) =>
				`${variant.sku}-${String(variant.nextUnitSequence + index).padStart(6, "0")}`,
		);

	const [existingSerial] = await tx
		.select({ serial: garmentUnits.serial })
		.from(garmentUnits)
		.where(inArray(garmentUnits.serial, serials))
		.limit(1);
	if (existingSerial) {
		throw new ServiceError(
			"CONFLICT",
			`Serial ${existingSerial.serial} already exists`,
		);
	}

	if (presentCodes.length > 0) {
		const [existingCode] = await tx
			.select({ code: garmentUnits.manufacturerCode })
			.from(garmentUnits)
			.where(inArray(garmentUnits.manufacturerCode, presentCodes))
			.limit(1);
		if (existingCode) {
			throw new ServiceError(
				"CONFLICT",
				`Manufacturer code ${existingCode.code} already exists`,
			);
		}
	}

	const inventoryRow = await lockInventoryRow(
		tx,
		input.variantId,
		input.branchId,
	);

	let units: GarmentUnitRow[];
	try {
		units = await tx
			.insert(garmentUnits)
			.values(
				serials.map((serial, index) => ({
					variantId: input.variantId,
					branchId: input.branchId,
					serial,
					manufacturerCode: manufacturerCodes[index] ?? null,
					status: "IN_STOCK" as const,
					notes: input.note?.trim() || null,
				})),
			)
			.returning();
	} catch (error) {
		if (isUniqueViolation(error)) {
			throw new ServiceError(
				"CONFLICT",
				"A serial or manufacturer code was received concurrently",
			);
		}
		throw error;
	}

	await tx
		.update(productVariants)
		.set({ nextUnitSequence: variant.nextUnitSequence + input.quantity })
		.where(eq(productVariants.id, variant.id));

	const [updatedInventory] = await tx
		.update(inventory)
		.set({ quantityOnHand: inventoryRow.quantityOnHand + input.quantity })
		.where(eq(inventory.id, inventoryRow.id))
		.returning();
	if (!updatedInventory) {
		throw new ServiceError("CONFLICT", "Inventory row could not be updated");
	}

	await tx.insert(stockMovements).values({
		variantId: input.variantId,
		branchId: input.branchId,
		quantityDelta: input.quantity,
		movementType: "RECEIPT",
		reasonCode: "UNIT_RECEIPT",
		referenceType: "EXTERNAL_RECEIPT",
		referenceId: input.reference,
		actorUserId: input.actorUserId,
		note: input.note?.trim() || `Received ${input.quantity} serialized unit(s)`,
	});

	return { units, inventory: updatedInventory };
}

/**
 * Write off one IN_STOCK unit as damaged. The unit leaves the sellable pool
 * forever (status DAMAGED), the branch projection drops by one and an
 * ADJUSTMENT movement with reason UNIT_DAMAGED records it. Callers must run
 * inside a transaction.
 */
export async function damageUnit(tx: Transaction, input: DamageUnitInput) {
	const reason = input.reason.trim();
	if (!reason) {
		throw new ServiceError("BAD_REQUEST", "A damage reason is required");
	}

	const [unit] = await tx
		.select()
		.from(garmentUnits)
		.where(eq(garmentUnits.id, input.unitId))
		.for("update");
	if (!unit) {
		throw new ServiceError("NOT_FOUND", "Unit not found");
	}
	if (unit.status !== "IN_STOCK") {
		throw new ServiceError(
			"CONFLICT",
			`Only in-stock units can be damaged (status ${unit.status})`,
		);
	}

	const [inventoryRow] = await tx
		.select()
		.from(inventory)
		.where(
			and(
				eq(inventory.variantId, unit.variantId),
				eq(inventory.branchId, unit.branchId),
			),
		)
		.for("update");
	if (!inventoryRow) {
		throw new ServiceError("CONFLICT", "Inventory row for the unit is missing");
	}
	if (inventoryRow.quantityOnHand < 1) {
		throw new ServiceError("CONFLICT", "The unit is not reflected in stock");
	}
	if (inventoryRow.quantityReserved > inventoryRow.quantityOnHand - 1) {
		throw new ServiceError(
			"CONFLICT",
			"Damaging this unit would drop stock below the reserved quantity",
		);
	}

	const [updatedInventory] = await tx
		.update(inventory)
		.set({ quantityOnHand: inventoryRow.quantityOnHand - 1 })
		.where(eq(inventory.id, inventoryRow.id))
		.returning();
	if (!updatedInventory) {
		throw new ServiceError("CONFLICT", "Inventory row could not be updated");
	}

	const [updated] = await tx
		.update(garmentUnits)
		.set({ status: "DAMAGED" })
		.where(eq(garmentUnits.id, unit.id))
		.returning();
	if (!updated) {
		throw new ServiceError("CONFLICT", "Unit could not be damaged");
	}

	await tx.insert(stockMovements).values({
		variantId: unit.variantId,
		branchId: unit.branchId,
		quantityDelta: -1,
		movementType: "ADJUSTMENT",
		reasonCode: "UNIT_DAMAGED",
		referenceType: "GARMENT_UNIT",
		referenceId: unit.id,
		actorUserId: input.actorUserId,
		note: reason,
	});

	await recordAudit(tx, {
		actorUserId: input.actorUserId,
		action: "unit.damage",
		entityType: "garment_unit",
		entityId: unit.id,
		before: { status: unit.status },
		after: { status: updated.status, reason },
	});

	return updated;
}

/** One unit with catalogue identity, for authorization and detail screens. */
export async function getUnit(db: Database, unitId: string) {
	const [row] = await db
		.select({
			unit: garmentUnits,
			sku: productVariants.sku,
			size: productVariants.size,
			colour: productVariants.colour,
			productId: products.id,
			productName: products.name,
			styleNumber: products.styleNumber,
		})
		.from(garmentUnits)
		.innerJoin(productVariants, eq(productVariants.id, garmentUnits.variantId))
		.innerJoin(products, eq(products.id, productVariants.productId))
		.where(eq(garmentUnits.id, unitId));

	if (!row) {
		throw new ServiceError("NOT_FOUND", "Unit not found");
	}

	return {
		...row.unit,
		sku: row.sku,
		size: row.size,
		colour: row.colour,
		product: {
			id: row.productId,
			name: row.productName,
			styleNumber: row.styleNumber,
		},
	};
}

/** Staff unit list, branch-scoped by the router before it is called. */
export async function listUnits(db: Database, input: ListUnitsInput) {
	const conditions: SQL[] = [];

	if (input.branchId) {
		conditions.push(eq(garmentUnits.branchId, input.branchId));
	} else if (input.branchIds && input.branchIds !== "all") {
		if (input.branchIds.length === 0) {
			return { items: [], total: 0 };
		}
		conditions.push(inArray(garmentUnits.branchId, input.branchIds));
	}
	if (input.variantId) {
		conditions.push(eq(garmentUnits.variantId, input.variantId));
	}
	if (input.status) {
		conditions.push(eq(garmentUnits.status, input.status));
	}
	if (input.search) {
		const pattern = likePattern(input.search);
		conditions.push(
			or(
				ilike(garmentUnits.serial, pattern),
				ilike(garmentUnits.manufacturerCode, pattern),
				ilike(productVariants.sku, pattern),
			) as SQL,
		);
	}

	const where = conditions.length ? and(...conditions) : undefined;

	const [rows, total] = await Promise.all([
		db
			.select({
				unit: garmentUnits,
				sku: productVariants.sku,
				size: productVariants.size,
				colour: productVariants.colour,
				productId: products.id,
				productName: products.name,
				styleNumber: products.styleNumber,
			})
			.from(garmentUnits)
			.innerJoin(
				productVariants,
				eq(productVariants.id, garmentUnits.variantId),
			)
			.innerJoin(products, eq(products.id, productVariants.productId))
			.where(where)
			.orderBy(desc(garmentUnits.receivedAt), asc(garmentUnits.serial))
			.limit(input.limit)
			.offset(input.offset),
		db
			.select({ value: count() })
			.from(garmentUnits)
			.innerJoin(
				productVariants,
				eq(productVariants.id, garmentUnits.variantId),
			)
			.where(where),
	]);

	return {
		items: rows.map((row) => ({
			...row.unit,
			sku: row.sku,
			size: row.size,
			colour: row.colour,
			product: {
				id: row.productId,
				name: row.productName,
				styleNumber: row.styleNumber,
			},
		})),
		total: total[0]?.value ?? 0,
	};
}

/**
 * Switch a variant between QUANTITY and SERIALIZED tracking (U-004).
 *
 * - to SERIALIZED: no on-hand or reserved stock and no active unit;
 * - to QUANTITY: every unit must be closed (SOLD or DAMAGED).
 *
 * The variant row is locked, so a concurrent receipt, transfer or mode change
 * cannot slip in between the guard and the update. The change is audited.
 */
export async function setTrackingMode(
	db: Database,
	input: SetTrackingModeInput,
) {
	return await db.transaction(async (tx) => {
		const variant = await lockVariant(tx, input.variantId);
		if (variant.trackingMode === input.mode) {
			return variant;
		}

		const [stock] = await tx
			.select({
				onHand: sql<number>`coalesce(sum(${inventory.quantityOnHand}), 0)::int`,
				reserved: sql<number>`coalesce(sum(${inventory.quantityReserved}), 0)::int`,
			})
			.from(inventory)
			.where(eq(inventory.variantId, variant.id));

		if (input.mode === "SERIALIZED") {
			if ((stock?.onHand ?? 0) > 0 || (stock?.reserved ?? 0) > 0) {
				throw new ServiceError(
					"CONFLICT",
					"Stock must be zero before switching to serialized tracking",
				);
			}
			const [active] = await tx
				.select({ value: count() })
				.from(garmentUnits)
				.where(
					and(
						eq(garmentUnits.variantId, variant.id),
						notInArray(garmentUnits.status, ["SOLD", "DAMAGED"]),
					),
				);
			if ((active?.value ?? 0) > 0) {
				throw new ServiceError(
					"CONFLICT",
					"Every unit must be closed before switching to serialized tracking",
				);
			}
		} else {
			const [open] = await tx
				.select({ value: count() })
				.from(garmentUnits)
				.where(
					and(
						eq(garmentUnits.variantId, variant.id),
						inArray(garmentUnits.status, [
							"IN_STOCK",
							"RESERVED",
							"IN_TRANSFER",
						]),
					),
				);
			if ((open?.value ?? 0) > 0) {
				throw new ServiceError(
					"CONFLICT",
					"Every unit must be sold or damaged before switching to quantity tracking",
				);
			}
		}

		const [updated] = await tx
			.update(productVariants)
			.set({ trackingMode: input.mode })
			.where(eq(productVariants.id, variant.id))
			.returning();
		if (!updated) {
			throw new ServiceError("CONFLICT", "Tracking mode could not be updated");
		}

		await recordAudit(tx, {
			actorUserId: input.actorUserId,
			action: "variant.set_tracking_mode",
			entityType: "product_variant",
			entityId: variant.id,
			before: { trackingMode: variant.trackingMode },
			after: { trackingMode: input.mode },
		});

		return updated;
	});
}
