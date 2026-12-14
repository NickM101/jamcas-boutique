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
import { and, eq } from "drizzle-orm";

import { ServiceError } from "./errors";

/** A Drizzle transaction, so helpers work inside `db.transaction`. */
export type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0];

export type AdjustStockInput = {
	variantId: string;
	branchId: string;
	quantityDelta: number;
	reasonCode: string;
	note?: string | null;
	actorUserId: string;
};

export type ReceiveStockInput = {
	variantId: string;
	branchId: string;
	quantity: number;
	reference: string;
	note?: string | null;
	actorUserId: string;
};

async function assertVariantAndBranch(
	tx: Transaction,
	variantId: string,
	branchId: string,
) {
	const [variant] = await tx
		.select({ id: productVariants.id })
		.from(productVariants)
		.where(eq(productVariants.id, variantId));
	if (!variant) {
		throw new ServiceError("NOT_FOUND", "Variant not found");
	}

	const [branch] = await tx
		.select({ id: branches.id })
		.from(branches)
		.where(eq(branches.id, branchId));
	if (!branch) {
		throw new ServiceError("NOT_FOUND", "Branch not found");
	}
}

/**
 * Lock an inventory row with SELECT ... FOR UPDATE, creating it first when the
 * variant has never been stocked at the branch. Callers must run inside a
 * transaction.
 */
export async function ensureAndLockInventory(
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

/** Lock an existing inventory row, returning undefined when it does not exist. */
export async function lockInventory(
	tx: Transaction,
	variantId: string,
	branchId: string,
) {
	const [row] = await tx
		.select()
		.from(inventory)
		.where(
			and(eq(inventory.variantId, variantId), eq(inventory.branchId, branchId)),
		)
		.for("update");
	return row;
}

/** Branch stock with variant and product details. */
export async function listBranchInventory(db: Database, branchId: string) {
	const rows = await db
		.select({
			inventoryId: inventory.id,
			variantId: inventory.variantId,
			branchId: inventory.branchId,
			quantityOnHand: inventory.quantityOnHand,
			quantityReserved: inventory.quantityReserved,
			reorderLevel: inventory.reorderLevel,
			updatedAt: inventory.updatedAt,
			sku: productVariants.sku,
			size: productVariants.size,
			colour: productVariants.colour,
			variantActive: productVariants.active,
			productId: products.id,
			productName: products.name,
			styleNumber: products.styleNumber,
			slug: products.slug,
		})
		.from(inventory)
		.innerJoin(productVariants, eq(productVariants.id, inventory.variantId))
		.innerJoin(products, eq(products.id, productVariants.productId))
		.where(eq(inventory.branchId, branchId))
		.orderBy(products.name, productVariants.sku);

	return rows.map((row) => ({
		...row,
		available: row.quantityOnHand - row.quantityReserved,
	}));
}

/** Public availability for one variant at one branch. */
export async function getAvailability(
	db: Database,
	variantId: string,
	branchId: string,
) {
	const [branch] = await db
		.select({ id: branches.id })
		.from(branches)
		.where(and(eq(branches.id, branchId), eq(branches.active, true)));
	if (!branch) {
		throw new ServiceError("NOT_FOUND", "Branch not found or inactive");
	}

	const [variant] = await db
		.select({ id: productVariants.id })
		.from(productVariants)
		.where(eq(productVariants.id, variantId));
	if (!variant) {
		throw new ServiceError("NOT_FOUND", "Variant not found");
	}

	const [row] = await db
		.select({
			quantityOnHand: inventory.quantityOnHand,
			quantityReserved: inventory.quantityReserved,
		})
		.from(inventory)
		.where(
			and(eq(inventory.variantId, variantId), eq(inventory.branchId, branchId)),
		);

	const onHand = row?.quantityOnHand ?? 0;
	const reserved = row?.quantityReserved ?? 0;

	return {
		variantId,
		branchId,
		onHand,
		reserved,
		available: Math.max(0, onHand - reserved),
	};
}

/**
 * Manual stock correction. Locks the row, rejects negative results and
 * results below the reserved quantity, and records an ADJUSTMENT movement.
 */
export async function adjustStock(db: Database, input: AdjustStockInput) {
	if (!Number.isInteger(input.quantityDelta) || input.quantityDelta === 0) {
		throw new ServiceError(
			"BAD_REQUEST",
			"Adjustment quantity must be a non-zero integer",
		);
	}
	if (!input.reasonCode.trim()) {
		throw new ServiceError("BAD_REQUEST", "A reason code is required");
	}

	return await db.transaction(async (tx) => {
		await assertVariantAndBranch(tx, input.variantId, input.branchId);
		const row = await ensureAndLockInventory(
			tx,
			input.variantId,
			input.branchId,
		);

		const nextOnHand = row.quantityOnHand + input.quantityDelta;
		if (nextOnHand < 0) {
			throw new ServiceError(
				"BAD_REQUEST",
				"Adjustment would make stock negative",
			);
		}
		if (nextOnHand < row.quantityReserved) {
			throw new ServiceError(
				"BAD_REQUEST",
				"Adjustment would drop stock below the reserved quantity",
			);
		}

		const [updated] = await tx
			.update(inventory)
			.set({ quantityOnHand: nextOnHand })
			.where(eq(inventory.id, row.id))
			.returning();
		if (!updated) {
			throw new ServiceError("NOT_FOUND", "Inventory row not found");
		}

		await tx.insert(stockMovements).values({
			variantId: input.variantId,
			branchId: input.branchId,
			quantityDelta: input.quantityDelta,
			movementType: "ADJUSTMENT",
			reasonCode: input.reasonCode,
			referenceType: "INVENTORY",
			referenceId: row.id,
			actorUserId: input.actorUserId,
			note: input.note ?? null,
		});

		return updated;
	});
}

/**
 * Receive stock from outside the boutique (P-004): a RECEIPT movement with an
 * external reference. Not idempotent by itself; the reference is recorded for
 * audit and reconciliation.
 */
export async function receiveStock(db: Database, input: ReceiveStockInput) {
	if (!Number.isInteger(input.quantity) || input.quantity <= 0) {
		throw new ServiceError(
			"BAD_REQUEST",
			"Quantity must be a positive integer",
		);
	}
	if (!input.reference.trim()) {
		throw new ServiceError("BAD_REQUEST", "An external reference is required");
	}

	return await db.transaction(async (tx) => {
		await assertVariantAndBranch(tx, input.variantId, input.branchId);
		const row = await ensureAndLockInventory(
			tx,
			input.variantId,
			input.branchId,
		);

		const [updated] = await tx
			.update(inventory)
			.set({ quantityOnHand: row.quantityOnHand + input.quantity })
			.where(eq(inventory.id, row.id))
			.returning();
		if (!updated) {
			throw new ServiceError("NOT_FOUND", "Inventory row not found");
		}

		await tx.insert(stockMovements).values({
			variantId: input.variantId,
			branchId: input.branchId,
			quantityDelta: input.quantity,
			movementType: "RECEIPT",
			referenceType: "EXTERNAL_RECEIPT",
			referenceId: input.reference,
			actorUserId: input.actorUserId,
			note: input.note ?? null,
		});

		return updated;
	});
}
