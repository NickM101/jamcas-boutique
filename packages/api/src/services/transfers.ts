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
import { and, asc, desc, eq, inArray, or } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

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

async function loadItemsByTransfer(db: Database, transferIds: string[]) {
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

	return Map.groupBy(rows, (row) => row.item.transferId);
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
			.select({ id: productVariants.id })
			.from(productVariants)
			.where(inArray(productVariants.id, variantIds));
		if (variantRows.length !== variantIds.length) {
			throw new ServiceError("NOT_FOUND", "Variant not found");
		}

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

		for (const item of items) {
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

		for (const item of items) {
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
			for (const item of items) {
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
			product: {
				id: item.productId,
				name: item.productName,
				styleNumber: item.styleNumber,
			},
		})),
	};
}
