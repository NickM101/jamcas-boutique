import { randomUUID } from "node:crypto";
import type { Database } from "@jamcas-boutique/db";
import { branches } from "@jamcas-boutique/db/schema/branches";
import {
	products,
	productVariants,
} from "@jamcas-boutique/db/schema/catalogue";
import {
	inventory,
	stockMovements,
	stockTransferItems,
	stockTransfers,
} from "@jamcas-boutique/db/schema/inventory";
import {
	garmentUnits,
	stockTransferItemUnits,
} from "@jamcas-boutique/db/schema/units";
import { and, asc, desc, eq, inArray, isNull, or } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

import { isUniqueViolation } from "./admin/shared";
import { ServiceError } from "./errors";
import {
	ensureAndLockInventory,
	lockInventory,
	type Transaction,
} from "./inventory";

export type TransferStatus = (typeof stockTransfers.$inferSelect)["status"];

export type TransferItemInput = {
	variantId: string;
	quantity: number;
	/** IN_STOCK unit ids at the source branch; required for SERIALIZED. */
	unitIds?: string[];
};

export type CreateTransferInput = {
	fromBranchId: string;
	toBranchId: string;
	items: TransferItemInput[];
	requestedBy: string;
};

export type ListTransfersInput = {
	branchIds: "all" | string[];
	branchId?: string;
	status?: TransferStatus;
	limit: number;
	offset: number;
};

const fromBranch = alias(branches, "from_branch");
const toBranch = alias(branches, "to_branch");

function transferReference() {
	const date = new Date().toISOString().slice(0, 10).replaceAll("-", "");
	return `TRF-${date}-${randomUUID().slice(0, 8).toUpperCase()}`;
}

async function lockTransfer(tx: Transaction, transferId: string) {
	const [transfer] = await tx
		.select()
		.from(stockTransfers)
		.where(eq(stockTransfers.id, transferId))
		.for("update");

	if (!transfer) {
		throw new ServiceError("NOT_FOUND", "Transfer not found");
	}
	return transfer;
}

async function transferItems(tx: Transaction, transferId: string) {
	const items = await tx
		.select()
		.from(stockTransferItems)
		.where(eq(stockTransferItems.transferId, transferId))
		.orderBy(asc(stockTransferItems.variantId));

	if (items.length === 0) {
		throw new ServiceError("CONFLICT", "Transfer has no items");
	}
	return items;
}

function required<K, V>(map: Map<K, V>, key: K, message: string): V {
	const value = map.get(key);
	if (value === undefined) {
		throw new ServiceError("CONFLICT", message);
	}
	return value;
}

/** Tracking mode per variant, to enforce unit lists only for SERIALIZED. */
async function trackingModes(tx: Transaction, variantIds: string[]) {
	const rows = await tx
		.select({
			id: productVariants.id,
			trackingMode: productVariants.trackingMode,
		})
		.from(productVariants)
		.where(inArray(productVariants.id, variantIds));
	return new Map(rows.map((row) => [row.id, row.trackingMode]));
}

/**
 * Lock the garment units linked to one transfer item, in id order so two
 * transfers touching overlapping units cannot deadlock.
 */
async function lockItemUnits(tx: Transaction, transferItemId: string) {
	const links = await tx
		.select({ unitId: stockTransferItemUnits.garmentUnitId })
		.from(stockTransferItemUnits)
		.where(
			and(
				eq(stockTransferItemUnits.transferItemId, transferItemId),
				isNull(stockTransferItemUnits.releasedAt),
			),
		)
		.orderBy(asc(stockTransferItemUnits.garmentUnitId));

	if (links.length === 0) {
		return [];
	}

	return await tx
		.select()
		.from(garmentUnits)
		.where(
			inArray(
				garmentUnits.id,
				links.map((link) => link.unitId),
			),
		)
		.orderBy(asc(garmentUnits.id))
		.for("update");
}

/**
 * Validate the unit list of every item against its variant tracking mode and
 * return the link rows to insert. Units must be IN_STOCK at the source branch
 * and not already held by another transfer.
 */
async function resolveTransferUnits(
	tx: Transaction,
	input: CreateTransferInput,
	modeByVariant: Map<string, "QUANTITY" | "SERIALIZED">,
) {
	const allUnitIds = input.items.flatMap((item) => item.unitIds ?? []);
	if (new Set(allUnitIds).size !== allUnitIds.length) {
		throw new ServiceError(
			"BAD_REQUEST",
			"A unit may appear only once per transfer",
		);
	}

	for (const item of input.items) {
		const mode = required(
			modeByVariant,
			item.variantId,
			"Variant could not be loaded",
		);
		if (mode === "SERIALIZED") {
			if (!item.unitIds || item.unitIds.length !== item.quantity) {
				throw new ServiceError(
					"BAD_REQUEST",
					"Serialized transfer items must list exactly one unit per quantity",
				);
			}
		} else if ((item.unitIds?.length ?? 0) > 0) {
			throw new ServiceError(
				"BAD_REQUEST",
				"Quantity-tracked variants do not carry unit ids",
			);
		}
	}

	if (allUnitIds.length === 0) {
		return [];
	}

	const unitRows = await tx
		.select()
		.from(garmentUnits)
		.where(inArray(garmentUnits.id, allUnitIds));
	if (unitRows.length !== allUnitIds.length) {
		throw new ServiceError("NOT_FOUND", "One or more units were not found");
	}
	const unitsById = new Map(unitRows.map((unit) => [unit.id, unit]));

	const alreadyLinked = await tx
		.select({ unitId: stockTransferItemUnits.garmentUnitId })
		.from(stockTransferItemUnits)
		.where(
			and(
				inArray(stockTransferItemUnits.garmentUnitId, allUnitIds),
				isNull(stockTransferItemUnits.releasedAt),
			),
		)
		.limit(1);
	if (alreadyLinked.length > 0) {
		throw new ServiceError("CONFLICT", "A unit is already on another transfer");
	}

	for (const item of input.items) {
		for (const unitId of item.unitIds ?? []) {
			const unit = required(unitsById, unitId, "Unit not found");
			if (unit.variantId !== item.variantId) {
				throw new ServiceError(
					"BAD_REQUEST",
					`Unit ${unit.serial} does not belong to this variant`,
				);
			}
			if (unit.branchId !== input.fromBranchId) {
				throw new ServiceError(
					"BAD_REQUEST",
					`Unit ${unit.serial} is not at the source branch`,
				);
			}
			if (unit.status !== "IN_STOCK") {
				throw new ServiceError(
					"CONFLICT",
					`Unit ${unit.serial} is not in stock (status ${unit.status})`,
				);
			}
		}
	}

	return input.items.flatMap((item) =>
		(item.unitIds ?? []).map((unitId) => ({
			variantId: item.variantId,
			garmentUnitId: unitId,
		})),
	);
}

async function loadItemsByTransfer(db: Database, transferIds: string[]) {
	if (transferIds.length === 0) {
		return new Map<
			string,
			Array<
				{
					item: typeof stockTransferItems.$inferSelect;
					sku: string;
					size: string | null;
					colour: string | null;
					productId: string;
					productName: string;
					styleNumber: string;
					slug: string;
				} & {
					units: Array<{
						id: string;
						serial: string;
						status: (typeof garmentUnits.$inferSelect)["status"];
						branchId: string;
					}>;
				}
			>
		>();
	}

	const rows = await db
		.select({
			item: stockTransferItems,
			sku: productVariants.sku,
			size: productVariants.size,
			colour: productVariants.colour,
			productId: products.id,
			productName: products.name,
			styleNumber: products.styleNumber,
			slug: products.slug,
		})
		.from(stockTransferItems)
		.innerJoin(
			productVariants,
			eq(productVariants.id, stockTransferItems.variantId),
		)
		.innerJoin(products, eq(products.id, productVariants.productId))
		.where(inArray(stockTransferItems.transferId, transferIds))
		.orderBy(productVariants.sku);

	const unitRows = await db
		.select({
			itemId: stockTransferItemUnits.transferItemId,
			id: garmentUnits.id,
			serial: garmentUnits.serial,
			status: garmentUnits.status,
			branchId: garmentUnits.branchId,
		})
		.from(stockTransferItemUnits)
		.innerJoin(
			garmentUnits,
			eq(garmentUnits.id, stockTransferItemUnits.garmentUnitId),
		)
		.where(
			inArray(
				stockTransferItemUnits.transferItemId,
				rows.map((row) => row.item.id),
			),
		)
		.orderBy(asc(garmentUnits.serial));
	const unitsByItem = Map.groupBy(unitRows, (row) => row.itemId);

	const grouped = new Map<
		string,
		Array<(typeof rows)[number] & { units: typeof unitRows }>
	>();
	for (const row of rows) {
		const list = grouped.get(row.item.transferId) ?? [];
		list.push({ ...row, units: unitsByItem.get(row.item.id) ?? [] });
		grouped.set(row.item.transferId, list);
	}
	return grouped;
}

/** Create a PENDING transfer. No stock moves until dispatch. */
export async function createTransfer(db: Database, input: CreateTransferInput) {
	if (input.fromBranchId === input.toBranchId) {
		throw new ServiceError(
			"BAD_REQUEST",
			"Source and destination branches must differ",
		);
	}
	if (input.items.length === 0) {
		throw new ServiceError("BAD_REQUEST", "A transfer needs at least one item");
	}
	if (
		input.items.some(
			(item) => !Number.isInteger(item.quantity) || item.quantity <= 0,
		)
	) {
		throw new ServiceError(
			"BAD_REQUEST",
			"Transfer item quantities must be positive integers",
		);
	}

	const variantIds = input.items.map((item) => item.variantId);
	if (new Set(variantIds).size !== variantIds.length) {
		throw new ServiceError(
			"BAD_REQUEST",
			"Each variant may appear only once per transfer",
		);
	}

	return await db.transaction(async (tx) => {
		const branchRows = await tx
			.select({ id: branches.id, active: branches.active })
			.from(branches)
			.where(inArray(branches.id, [input.fromBranchId, input.toBranchId]));
		if (branchRows.length !== 2) {
			throw new ServiceError("NOT_FOUND", "Branch not found");
		}
		if (branchRows.some((branch) => !branch.active)) {
			throw new ServiceError("BAD_REQUEST", "Branch is inactive");
		}

		const variantRows = await tx
			.select({
				id: productVariants.id,
				trackingMode: productVariants.trackingMode,
			})
			.from(productVariants)
			.where(inArray(productVariants.id, variantIds));
		if (variantRows.length !== variantIds.length) {
			throw new ServiceError("NOT_FOUND", "Variant not found");
		}

		const modeByVariant = new Map(
			variantRows.map((row) => [row.id, row.trackingMode]),
		);
		const pendingUnitLinks = await resolveTransferUnits(
			tx,
			input,
			modeByVariant,
		);

		const [transfer] = await tx
			.insert(stockTransfers)
			.values({
				reference: transferReference(),
				fromBranchId: input.fromBranchId,
				toBranchId: input.toBranchId,
				requestedBy: input.requestedBy,
			})
			.returning();
		if (!transfer) {
			throw new ServiceError("CONFLICT", "Transfer could not be created");
		}

		const items = await tx
			.insert(stockTransferItems)
			.values(
				input.items.map((item) => ({
					transferId: transfer.id,
					variantId: item.variantId,
					quantity: item.quantity,
				})),
			)
			.returning();

		if (pendingUnitLinks.length > 0) {
			const itemByVariant = new Map(
				items.map((item) => [item.variantId, item]),
			);
			try {
				await tx.insert(stockTransferItemUnits).values(
					pendingUnitLinks.map((link) => ({
						transferItemId: required(
							itemByVariant,
							link.variantId,
							"Transfer item could not be stored",
						).id,
						garmentUnitId: link.garmentUnitId,
					})),
				);
			} catch (error) {
				if (isUniqueViolation(error)) {
					throw new ServiceError(
						"CONFLICT",
						"A unit was taken by another transfer",
					);
				}
				throw error;
			}
		}

		return { ...transfer, items };
	});
}

/**
 * PENDING -> DISPATCHED. Locks the transfer and every source inventory row
 * (in variant order to avoid deadlocks), checks available stock, decrements
 * the source and writes one TRANSFER_OUT movement per item.
 */
export async function dispatchTransfer(
	db: Database,
	input: { transferId: string; actorUserId: string },
) {
	return await db.transaction(async (tx) => {
		const transfer = await lockTransfer(tx, input.transferId);
		if (transfer.status !== "PENDING") {
			throw new ServiceError(
				"CONFLICT",
				`Cannot dispatch a transfer in status ${transfer.status}`,
			);
		}

		const items = await transferItems(tx, transfer.id);
		const modes = await trackingModes(
			tx,
			items.map((item) => item.variantId),
		);

		for (const item of items) {
			const units = await lockItemUnits(tx, item.id);
			const mode = required(modes, item.variantId, "Variant not found");
			if (mode === "SERIALIZED") {
				if (units.length !== item.quantity) {
					throw new ServiceError(
						"CONFLICT",
						"Transfer item unit count does not match its quantity",
					);
				}
			} else if (units.length > 0) {
				throw new ServiceError(
					"CONFLICT",
					"Quantity-tracked transfer items must not carry units",
				);
			}

			for (const unit of units) {
				if (unit.variantId !== item.variantId) {
					throw new ServiceError(
						"CONFLICT",
						`Unit ${unit.serial} does not belong to this transfer item`,
					);
				}
				if (unit.branchId !== transfer.fromBranchId) {
					throw new ServiceError(
						"CONFLICT",
						`Unit ${unit.serial} is not at the source branch`,
					);
				}
				if (unit.status !== "IN_STOCK") {
					throw new ServiceError(
						"CONFLICT",
						`Unit ${unit.serial} is not in stock (status ${unit.status})`,
					);
				}
			}

			if (units.length > 0) {
				await tx
					.update(garmentUnits)
					.set({ status: "IN_TRANSFER" })
					.where(
						inArray(
							garmentUnits.id,
							units.map((unit) => unit.id),
						),
					);
			}

			const row = await lockInventory(
				tx,
				item.variantId,
				transfer.fromBranchId,
			);
			if (!row) {
				throw new ServiceError(
					"CONFLICT",
					"Source branch has no inventory for this variant",
				);
			}

			const available = row.quantityOnHand - row.quantityReserved;
			if (available < item.quantity) {
				throw new ServiceError(
					"CONFLICT",
					`Insufficient available stock to dispatch variant ${item.variantId}`,
				);
			}

			await tx
				.update(inventory)
				.set({ quantityOnHand: row.quantityOnHand - item.quantity })
				.where(eq(inventory.id, row.id));

			await tx.insert(stockMovements).values({
				variantId: item.variantId,
				branchId: transfer.fromBranchId,
				quantityDelta: -item.quantity,
				movementType: "TRANSFER_OUT",
				reasonCode: "TRANSFER_DISPATCH",
				referenceType: "STOCK_TRANSFER",
				referenceId: transfer.id,
				actorUserId: input.actorUserId,
				note: `Transfer ${transfer.reference} dispatched`,
			});
		}

		const [updated] = await tx
			.update(stockTransfers)
			.set({ status: "DISPATCHED", dispatchedAt: new Date() })
			.where(eq(stockTransfers.id, transfer.id))
			.returning();
		if (!updated) {
			throw new ServiceError("NOT_FOUND", "Transfer not found");
		}

		return { ...updated, items };
	});
}

/**
 * DISPATCHED -> RECEIVED (single receipt, P-008). Locks the transfer, so a
 * second receive sees RECEIVED and is rejected. Increments the destination and
 * writes one TRANSFER_IN movement per item.
 */
export async function receiveTransfer(
	db: Database,
	input: { transferId: string; actorUserId: string },
) {
	return await db.transaction(async (tx) => {
		const transfer = await lockTransfer(tx, input.transferId);
		if (transfer.status !== "DISPATCHED") {
			throw new ServiceError(
				"CONFLICT",
				`Only dispatched transfers can be received (status ${transfer.status})`,
			);
		}

		const items = await transferItems(tx, transfer.id);
		const modes = await trackingModes(
			tx,
			items.map((item) => item.variantId),
		);

		for (const item of items) {
			const units = await lockItemUnits(tx, item.id);
			const mode = required(modes, item.variantId, "Variant not found");
			if (mode === "SERIALIZED") {
				if (units.length !== item.quantity) {
					throw new ServiceError(
						"CONFLICT",
						"Transfer item unit count does not match its quantity",
					);
				}
			} else if (units.length > 0) {
				throw new ServiceError(
					"CONFLICT",
					"Quantity-tracked transfer items must not carry units",
				);
			}

			for (const unit of units) {
				if (unit.variantId !== item.variantId) {
					throw new ServiceError(
						"CONFLICT",
						`Unit ${unit.serial} does not belong to this transfer item`,
					);
				}
				if (unit.branchId !== transfer.fromBranchId) {
					throw new ServiceError(
						"CONFLICT",
						`Unit ${unit.serial} is not at the source branch`,
					);
				}
				if (unit.status !== "IN_TRANSFER") {
					throw new ServiceError(
						"CONFLICT",
						`Unit ${unit.serial} is not in transit (status ${unit.status})`,
					);
				}
			}

			if (units.length > 0) {
				await tx
					.update(garmentUnits)
					.set({ branchId: transfer.toBranchId, status: "IN_STOCK" })
					.where(
						inArray(
							garmentUnits.id,
							units.map((unit) => unit.id),
						),
					);
				// The transfer receipt ends this holder's claim; the unit can be
				// transferred, reserved or sold again from its new branch.
				await tx
					.update(stockTransferItemUnits)
					.set({ releasedAt: new Date() })
					.where(
						and(
							eq(stockTransferItemUnits.transferItemId, item.id),
							isNull(stockTransferItemUnits.releasedAt),
						),
					);
			}

			const row = await ensureAndLockInventory(
				tx,
				item.variantId,
				transfer.toBranchId,
			);

			await tx
				.update(inventory)
				.set({ quantityOnHand: row.quantityOnHand + item.quantity })
				.where(eq(inventory.id, row.id));

			await tx.insert(stockMovements).values({
				variantId: item.variantId,
				branchId: transfer.toBranchId,
				quantityDelta: item.quantity,
				movementType: "TRANSFER_IN",
				reasonCode: "TRANSFER_RECEIPT",
				referenceType: "STOCK_TRANSFER",
				referenceId: transfer.id,
				actorUserId: input.actorUserId,
				note: `Transfer ${transfer.reference} received`,
			});
		}

		const [updated] = await tx
			.update(stockTransfers)
			.set({ status: "RECEIVED", receivedAt: new Date() })
			.where(eq(stockTransfers.id, transfer.id))
			.returning();
		if (!updated) {
			throw new ServiceError("NOT_FOUND", "Transfer not found");
		}

		return { ...updated, items };
	});
}

/**
 * PENDING or DISPATCHED -> CANCELLED. A dispatched transfer is restored to its
 * source branch with TRANSFER_IN movements (the stock physically comes back).
 */
export async function cancelTransfer(
	db: Database,
	input: { transferId: string; actorUserId: string },
) {
	return await db.transaction(async (tx) => {
		const transfer = await lockTransfer(tx, input.transferId);
		if (transfer.status !== "PENDING" && transfer.status !== "DISPATCHED") {
			throw new ServiceError(
				"CONFLICT",
				`Cannot cancel a transfer in status ${transfer.status}`,
			);
		}

		const items = await transferItems(tx, transfer.id);

		if (transfer.status === "DISPATCHED") {
			const modes = await trackingModes(
				tx,
				items.map((item) => item.variantId),
			);

			for (const item of items) {
				const units = await lockItemUnits(tx, item.id);
				const mode = required(modes, item.variantId, "Variant not found");
				if (mode === "SERIALIZED") {
					if (units.length !== item.quantity) {
						throw new ServiceError(
							"CONFLICT",
							"Transfer item unit count does not match its quantity",
						);
					}
				} else if (units.length > 0) {
					throw new ServiceError(
						"CONFLICT",
						"Quantity-tracked transfer items must not carry units",
					);
				}

				for (const unit of units) {
					if (unit.branchId !== transfer.fromBranchId) {
						throw new ServiceError(
							"CONFLICT",
							`Unit ${unit.serial} is not at the source branch`,
						);
					}
					if (unit.status !== "IN_TRANSFER") {
						throw new ServiceError(
							"CONFLICT",
							`Unit ${unit.serial} is not in transit (status ${unit.status})`,
						);
					}
				}

				if (units.length > 0) {
					await tx
						.update(garmentUnits)
						.set({ status: "IN_STOCK" })
						.where(
							inArray(
								garmentUnits.id,
								units.map((unit) => unit.id),
							),
						);
				}

				const row = await lockInventory(
					tx,
					item.variantId,
					transfer.fromBranchId,
				);
				if (!row) {
					throw new ServiceError(
						"CONFLICT",
						"Source inventory row is missing; cannot restore stock",
					);
				}

				await tx
					.update(inventory)
					.set({ quantityOnHand: row.quantityOnHand + item.quantity })
					.where(eq(inventory.id, row.id));

				await tx.insert(stockMovements).values({
					variantId: item.variantId,
					branchId: transfer.fromBranchId,
					quantityDelta: item.quantity,
					movementType: "TRANSFER_IN",
					reasonCode: "TRANSFER_CANCELLED",
					referenceType: "STOCK_TRANSFER",
					referenceId: transfer.id,
					actorUserId: input.actorUserId,
					note: `Transfer ${transfer.reference} cancelled; stock restored to source`,
				});
			}
		}

		// Cancelling ends every active unit link, including a pending transfer
		// whose units never left stock.
		for (const item of items) {
			await tx
				.update(stockTransferItemUnits)
				.set({ releasedAt: new Date() })
				.where(
					and(
						eq(stockTransferItemUnits.transferItemId, item.id),
						isNull(stockTransferItemUnits.releasedAt),
					),
				);
		}

		const [updated] = await tx
			.update(stockTransfers)
			.set({ status: "CANCELLED", cancelledAt: new Date() })
			.where(eq(stockTransfers.id, transfer.id))
			.returning();
		if (!updated) {
			throw new ServiceError("NOT_FOUND", "Transfer not found");
		}

		return { ...updated, items };
	});
}

/** List transfers visible to the caller's branch scope. */
export async function listTransfers(db: Database, input: ListTransfersInput) {
	const conditions = [];

	if (input.branchId) {
		conditions.push(
			or(
				eq(stockTransfers.fromBranchId, input.branchId),
				eq(stockTransfers.toBranchId, input.branchId),
			),
		);
	} else if (input.branchIds !== "all") {
		if (input.branchIds.length === 0) {
			return [];
		}
		conditions.push(
			or(
				inArray(stockTransfers.fromBranchId, input.branchIds),
				inArray(stockTransfers.toBranchId, input.branchIds),
			),
		);
	}

	if (input.status) {
		conditions.push(eq(stockTransfers.status, input.status));
	}

	const where = conditions.length === 0 ? undefined : and(...conditions);

	const rows = await db
		.select({
			transfer: stockTransfers,
			fromBranch: { id: fromBranch.id, name: fromBranch.name },
			toBranch: { id: toBranch.id, name: toBranch.name },
		})
		.from(stockTransfers)
		.innerJoin(fromBranch, eq(fromBranch.id, stockTransfers.fromBranchId))
		.innerJoin(toBranch, eq(toBranch.id, stockTransfers.toBranchId))
		.where(where)
		.orderBy(desc(stockTransfers.createdAt))
		.limit(input.limit)
		.offset(input.offset);

	const itemsByTransfer = await loadItemsByTransfer(
		db,
		rows.map((row) => row.transfer.id),
	);

	return rows.map((row) => ({
		...row.transfer,
		fromBranch: row.fromBranch,
		toBranch: row.toBranch,
		items: (itemsByTransfer.get(row.transfer.id) ?? []).map((item) => ({
			...item.item,
			sku: item.sku,
			size: item.size,
			colour: item.colour,
			unitIds: item.units.map((unit) => unit.id),
			units: item.units,
			product: {
				id: item.productId,
				name: item.productName,
				styleNumber: item.styleNumber,
			},
		})),
	}));
}

/** Transfer detail by id. */
export async function getTransfer(db: Database, transferId: string) {
	const [row] = await db
		.select({
			transfer: stockTransfers,
			fromBranch: { id: fromBranch.id, name: fromBranch.name },
			toBranch: { id: toBranch.id, name: toBranch.name },
		})
		.from(stockTransfers)
		.innerJoin(fromBranch, eq(fromBranch.id, stockTransfers.fromBranchId))
		.innerJoin(toBranch, eq(toBranch.id, stockTransfers.toBranchId))
		.where(eq(stockTransfers.id, transferId));

	if (!row) {
		throw new ServiceError("NOT_FOUND", "Transfer not found");
	}

	const itemsByTransfer = await loadItemsByTransfer(db, [row.transfer.id]);

	return {
		...row.transfer,
		fromBranch: row.fromBranch,
		toBranch: row.toBranch,
		items: (itemsByTransfer.get(row.transfer.id) ?? []).map((item) => ({
			...item.item,
			sku: item.sku,
			size: item.size,
			colour: item.colour,
			unitIds: item.units.map((unit) => unit.id),
			units: item.units,
			product: {
				id: item.productId,
				name: item.productName,
				styleNumber: item.styleNumber,
			},
		})),
	};
}
