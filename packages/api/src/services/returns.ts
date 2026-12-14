import { randomUUID } from "node:crypto";
import type { Database } from "@jamcas-boutique/db";
import { branches, branchSettings } from "@jamcas-boutique/db/schema/branches";
import { customerProfiles } from "@jamcas-boutique/db/schema/customers";
import {
	inventory,
	stockMovements,
} from "@jamcas-boutique/db/schema/inventory";
import {
	loyaltyAccounts,
	loyaltyTransactions,
} from "@jamcas-boutique/db/schema/loyalty";
import {
	refunds,
	returnItems,
	returnStatusHistory,
	returns,
} from "@jamcas-boutique/db/schema/returns";
import { payments, saleItems, sales } from "@jamcas-boutique/db/schema/sales";
import {
	garmentUnits,
	returnItemUnits,
	saleItemUnits,
} from "@jamcas-boutique/db/schema/units";
import {
	and,
	asc,
	desc,
	eq,
	inArray,
	isNull,
	like,
	ne,
	notInArray,
	sql,
} from "drizzle-orm";

import { ServiceError } from "./errors";
import type { Transaction } from "./inventory";
import { ensureAndLockInventory } from "./inventory";
import { lockUnitsByIds, trackingModesByVariant } from "./unit-allocation";

/**
 * Returns, refunds and loyalty compensation (S-004; FR-09..FR-12).
 *
 * Concurrency policy:
 * - a return row is locked before every status transition;
 * - `create_return` locks the sale row, so two requests cannot oversell the
 *   remaining returnable quantity;
 * - inventory rows are locked in variant-id order on restock;
 * - the loyalty account is the serialisation point for points compensation;
 * - refund idempotency keys make a retried completion exactly-once.
 */

const RETURN_WINDOW_MS = 14 * 24 * 60 * 60 * 1000;

export type ReturnRow = typeof returns.$inferSelect;
export type ReturnItemRow = typeof returnItems.$inferSelect;
export type RefundRow = typeof refunds.$inferSelect;
export type ReturnStatusHistoryRow = typeof returnStatusHistory.$inferSelect;
export type ReturnStatus = ReturnRow["status"];
export type ReturnItemCondition = ReturnItemRow["condition"];

export type ReturnItemInput = {
	saleItemId: string;
	quantity: number;
	condition: ReturnItemCondition;
	restock?: boolean;
};

export type CreateReturnInput = {
	saleId: string;
	items: ReturnItemInput[];
	reason: string;
	notes?: string | null;
	actorUserId: string;
};

export type ReturnItemDetail = ReturnItemRow & {
	saleItem: {
		skuSnapshot: string;
		productNameSnapshot: string;
		sizeSnapshot: string | null;
		colourSnapshot: string | null;
		soldQuantity: number;
		lineTotalMinor: number;
	};
	/** Physical units received for this line, with their post-return status. */
	units?: Array<{
		id: string;
		serial: string;
		status: (typeof garmentUnits.$inferSelect)["status"];
		releasedAt: Date | null;
	}>;
};

export type ReceiveReturnInput = {
	returnId: string;
	actorUserId: string;
	reason?: string | null;
	/**
	 * Explicit units per return item (serialized variants). Omitted, the oldest
	 * units still linked to the sale item are returned.
	 */
	items?: Array<{ returnItemId: string; unitIds: string[] }>;
};

export type ReturnDetail = ReturnRow & {
	sale: {
		id: string;
		reference: string;
		status: (typeof sales.$inferSelect)["status"];
		totalMinor: number;
		completedAt: Date | null;
	};
	branch: { id: string; name: string };
	customerProfile: {
		id: string;
		userId: string;
		fullName: string | null;
		phone: string | null;
	} | null;
	items: ReturnItemDetail[];
	refunds: RefundRow[];
	history: ReturnStatusHistoryRow[];
};

export type ReturnSummary = ReturnRow & {
	saleReference: string;
	branchName: string;
	customerFullName: string | null;
	itemQuantity: number;
	refundTotalMinor: number;
};

export type ListReturnsInput = {
	branchIds: "all" | string[];
	branchId?: string;
	status?: ReturnStatus;
	saleId?: string;
	limit: number;
	offset: number;
};

type QueryExecutor = Database | Transaction;

/* ------------------------------------------------------------------ */
/* Shared helpers                                                      */
/* ------------------------------------------------------------------ */

function localDate(instant: Date, timeZone: string): string {
	const parts = new Intl.DateTimeFormat("en-US", {
		timeZone,
		year: "numeric",
		month: "2-digit",
		day: "2-digit",
	}).formatToParts(instant);
	const value = (type: string) =>
		parts.find((part) => part.type === type)?.value ?? "";
	return `${value("year")}${value("month")}${value("day")}`;
}

async function returnReference(
	tx: Transaction,
	branchId: string,
): Promise<string> {
	const [settings] = await tx
		.select({ timezone: branchSettings.timezone })
		.from(branchSettings)
		.where(eq(branchSettings.branchId, branchId));
	const date = localDate(new Date(), settings?.timezone ?? "UTC");
	return `RET-${date}-${randomUUID().slice(0, 8).toUpperCase()}`;
}

async function recordHistory(
	tx: Transaction,
	input: {
		returnId: string;
		fromStatus: ReturnStatus | null;
		toStatus: ReturnStatus;
		actorUserId: string | null;
		reason?: string | null;
	},
) {
	await tx.insert(returnStatusHistory).values({
		returnId: input.returnId,
		fromStatus: input.fromStatus,
		toStatus: input.toStatus,
		actorUserId: input.actorUserId,
		reason: input.reason ?? null,
	});
}

async function loadReturnDetail(
	executor: QueryExecutor,
	returnId: string,
): Promise<ReturnDetail> {
	const [row] = await executor
		.select({
			ret: returns,
			sale: {
				id: sales.id,
				reference: sales.reference,
				status: sales.status,
				totalMinor: sales.totalMinor,
				completedAt: sales.completedAt,
			},
			branch: { id: branches.id, name: branches.name },
			customer: {
				id: customerProfiles.id,
				userId: customerProfiles.userId,
				fullName: customerProfiles.fullName,
				phone: customerProfiles.phone,
			},
		})
		.from(returns)
		.innerJoin(sales, eq(sales.id, returns.saleId))
		.innerJoin(branches, eq(branches.id, returns.branchId))
		.leftJoin(
			customerProfiles,
			eq(customerProfiles.id, returns.customerProfileId),
		)
		.where(eq(returns.id, returnId));

	if (!row) {
		throw new ServiceError("NOT_FOUND", "Return not found");
	}

	const [itemRows, refundRows, historyRows] = await Promise.all([
		executor
			.select({
				item: returnItems,
				saleItem: {
					skuSnapshot: saleItems.skuSnapshot,
					productNameSnapshot: saleItems.productNameSnapshot,
					sizeSnapshot: saleItems.sizeSnapshot,
					colourSnapshot: saleItems.colourSnapshot,
					soldQuantity: saleItems.quantity,
					lineTotalMinor: saleItems.lineTotalMinor,
				},
			})
			.from(returnItems)
			.innerJoin(saleItems, eq(saleItems.id, returnItems.saleItemId))
			.where(eq(returnItems.returnId, returnId))
			.orderBy(asc(returnItems.variantId)),
		executor
			.select()
			.from(refunds)
			.where(eq(refunds.returnId, returnId))
			.orderBy(asc(refunds.createdAt)),
		executor
			.select()
			.from(returnStatusHistory)
			.where(eq(returnStatusHistory.returnId, returnId))
			.orderBy(asc(returnStatusHistory.createdAt)),
	]);

	const itemIds = itemRows.map((row) => row.item.id);
	const unitRows =
		itemIds.length === 0
			? []
			: await executor
					.select({
						returnItemId: returnItemUnits.returnItemId,
						unit: garmentUnits,
						releasedAt: returnItemUnits.releasedAt,
					})
					.from(returnItemUnits)
					.innerJoin(
						garmentUnits,
						eq(garmentUnits.id, returnItemUnits.garmentUnitId),
					)
					.where(inArray(returnItemUnits.returnItemId, itemIds))
					.orderBy(asc(garmentUnits.serial));
	const unitsByItem = Map.groupBy(unitRows, (row) => row.returnItemId);

	return {
		...row.ret,
		sale: row.sale,
		branch: row.branch,
		customerProfile: row.customer?.id ? row.customer : null,
		items: itemRows.map((item) => ({
			...item.item,
			saleItem: item.saleItem,
			units: (unitsByItem.get(item.item.id) ?? []).map((entry) => ({
				id: entry.unit.id,
				serial: entry.unit.serial,
				status: entry.unit.status,
				releasedAt: entry.releasedAt,
			})),
		})),
		refunds: refundRows,
		history: historyRows,
	};
}

async function lockReturn(
	tx: Transaction,
	returnId: string,
): Promise<ReturnRow> {
	const [row] = await tx
		.select()
		.from(returns)
		.where(eq(returns.id, returnId))
		.for("update");
	if (!row) {
		throw new ServiceError("NOT_FOUND", "Return not found");
	}
	return row;
}

/* ------------------------------------------------------------------ */
/* Create and lifecycle                                                */
/* ------------------------------------------------------------------ */

type PriorReturnTotals = Map<string, { quantity: number; refundMinor: number }>;

async function priorReturnTotals(
	tx: Transaction,
	saleId: string,
): Promise<PriorReturnTotals> {
	// Rejected and cancelled requests release their quantity and refund.
	const rows = await tx
		.select({
			saleItemId: returnItems.saleItemId,
			quantity: returnItems.quantity,
			refundMinor: returnItems.refundMinor,
		})
		.from(returnItems)
		.innerJoin(returns, eq(returns.id, returnItems.returnId))
		.where(
			and(
				eq(returns.saleId, saleId),
				notInArray(returns.status, ["REJECTED", "CANCELLED"]),
			),
		);

	const totals: PriorReturnTotals = new Map();
	for (const row of rows) {
		const current = totals.get(row.saleItemId) ?? {
			quantity: 0,
			refundMinor: 0,
		};
		current.quantity += row.quantity;
		current.refundMinor += row.refundMinor;
		totals.set(row.saleItemId, current);
	}
	return totals;
}

export async function createReturn(
	db: Database,
	input: CreateReturnInput,
): Promise<ReturnDetail> {
	const reason = input.reason?.trim();
	if (!reason) {
		throw new ServiceError("BAD_REQUEST", "A return reason is required");
	}
	if (input.items.length === 0) {
		throw new ServiceError("BAD_REQUEST", "A return needs at least one item");
	}
	const saleItemIds = input.items.map((item) => item.saleItemId);
	if (new Set(saleItemIds).size !== saleItemIds.length) {
		throw new ServiceError(
			"BAD_REQUEST",
			"Each sale item may appear only once per return",
		);
	}
	for (const item of input.items) {
		if (!Number.isInteger(item.quantity) || item.quantity <= 0) {
			throw new ServiceError(
				"BAD_REQUEST",
				"Return quantities must be positive integers",
			);
		}
	}

	return await db.transaction(async (tx) => {
		const [sale] = await tx
			.select()
			.from(sales)
			.where(eq(sales.id, input.saleId))
			.for("update");
		if (!sale) {
			throw new ServiceError("NOT_FOUND", "Sale not found");
		}
		if (sale.status !== "COMPLETED") {
			throw new ServiceError(
				"CONFLICT",
				"Only completed sales can be returned",
			);
		}

		// S-004: 14 days from completion; older data falls back to creation.
		const returnableFrom = sale.completedAt ?? sale.createdAt;
		if (Date.now() - returnableFrom.getTime() > RETURN_WINDOW_MS) {
			throw new ServiceError(
				"BAD_REQUEST",
				"Returns are only accepted within 14 days of a completed sale",
			);
		}

		const lines = await tx
			.select()
			.from(saleItems)
			.where(eq(saleItems.saleId, sale.id));
		const lineById = new Map(lines.map((line) => [line.id, line]));
		const prior = await priorReturnTotals(tx, sale.id);

		const resolved = input.items.map((item) => {
			const line = lineById.get(item.saleItemId);
			if (!line) {
				throw new ServiceError(
					"BAD_REQUEST",
					"Return item does not belong to the sale",
				);
			}
			const already = prior.get(item.saleItemId) ?? {
				quantity: 0,
				refundMinor: 0,
			};
			const remainingQuantity = line.quantity - already.quantity;
			if (item.quantity > remainingQuantity) {
				throw new ServiceError(
					"BAD_REQUEST",
					`Return quantity exceeds the ${remainingQuantity} remaining for ${line.skuSnapshot}`,
				);
			}

			// Proportional to the sale line, capped by what is still
			// unrefunded for it. The unit refund is derived so the database
			// invariant refund = unit * quantity always holds.
			const proportional = Math.floor(
				(line.lineTotalMinor * item.quantity) / line.quantity,
			);
			const remainingRefund = line.lineTotalMinor - already.refundMinor;
			const capped = Math.min(proportional, remainingRefund);
			const unitRefundMinor = Math.floor(capped / item.quantity);
			const refundMinor = unitRefundMinor * item.quantity;

			return {
				saleItemId: line.id,
				variantId: line.variantId,
				quantity: item.quantity,
				condition: item.condition,
				restock: item.restock ?? true,
				unitRefundMinor,
				refundMinor,
			};
		});

		const [created] = await tx
			.insert(returns)
			.values({
				reference: await returnReference(tx, sale.branchId),
				saleId: sale.id,
				branchId: sale.branchId,
				customerProfileId: sale.customerProfileId,
				status: "REQUESTED",
				reason,
				requestedByUserId: input.actorUserId,
				notes: input.notes?.trim() || null,
			})
			.returning();
		if (!created) {
			throw new ServiceError("CONFLICT", "Return could not be created");
		}

		await tx
			.insert(returnItems)
			.values(resolved.map((item) => ({ returnId: created.id, ...item })));

		await recordHistory(tx, {
			returnId: created.id,
			fromStatus: null,
			toStatus: "REQUESTED",
			actorUserId: input.actorUserId,
			reason: "Return requested",
		});

		return await loadReturnDetail(tx, created.id);
	});
}

export async function approveReturn(
	db: Database,
	input: { returnId: string; actorUserId: string; reason?: string | null },
): Promise<ReturnDetail> {
	return await db.transaction(async (tx) => {
		const row = await lockReturn(tx, input.returnId);
		if (row.status !== "REQUESTED") {
			throw new ServiceError(
				"CONFLICT",
				`Cannot approve a return in status ${row.status}`,
			);
		}
		const now = new Date();
		await tx
			.update(returns)
			.set({
				status: "APPROVED",
				approvedAt: now,
				processedByUserId: input.actorUserId,
			})
			.where(eq(returns.id, row.id));
		await recordHistory(tx, {
			returnId: row.id,
			fromStatus: row.status,
			toStatus: "APPROVED",
			actorUserId: input.actorUserId,
			reason: input.reason?.trim() || "Return approved",
		});
		return await loadReturnDetail(tx, row.id);
	});
}

export async function rejectReturn(
	db: Database,
	input: { returnId: string; actorUserId: string; reason: string },
): Promise<ReturnDetail> {
	const reason = input.reason?.trim();
	if (!reason) {
		throw new ServiceError("BAD_REQUEST", "A rejection reason is required");
	}
	return await db.transaction(async (tx) => {
		const row = await lockReturn(tx, input.returnId);
		if (row.status !== "REQUESTED") {
			throw new ServiceError(
				"CONFLICT",
				`Cannot reject a return in status ${row.status}`,
			);
		}
		const now = new Date();
		await tx
			.update(returns)
			.set({
				status: "REJECTED",
				rejectedAt: now,
				processedByUserId: input.actorUserId,
			})
			.where(eq(returns.id, row.id));
		await recordHistory(tx, {
			returnId: row.id,
			fromStatus: row.status,
			toStatus: "REJECTED",
			actorUserId: input.actorUserId,
			reason,
		});
		return await loadReturnDetail(tx, row.id);
	});
}

/**
 * Receive the garments. Sellable, restockable items go back to on-hand stock
 * with an audited ADJUSTMENT movement; damaged or explicitly non-restocked
 * items never change stock (S-004).
 *
 * Serialized lines resolve their physical units from the sale item's active
 * sale links (oldest first) or from explicit unit ids in the input. Every
 * returned unit releases its sale link; sellable restocked units go back to
 * IN_STOCK, damaged units become DAMAGED and a sellable non-restocked unit
 * stays closed as SOLD so the projection never counts it.
 */
export async function receiveReturn(
	db: Database,
	input: ReceiveReturnInput,
): Promise<ReturnDetail> {
	return await db.transaction(async (tx) => {
		const row = await lockReturn(tx, input.returnId);
		if (row.status === "RECEIVED" || row.status === "COMPLETED") {
			return await loadReturnDetail(tx, row.id);
		}
		if (row.status !== "APPROVED") {
			throw new ServiceError(
				"CONFLICT",
				`Cannot receive a return in status ${row.status}`,
			);
		}

		// Serialise unit resolution for every return against this sale.
		const [sale] = await tx
			.select()
			.from(sales)
			.where(eq(sales.id, row.saleId))
			.for("update");
		if (!sale) {
			throw new ServiceError("NOT_FOUND", "Sale not found");
		}

		const items = await tx
			.select()
			.from(returnItems)
			.where(eq(returnItems.returnId, row.id))
			.orderBy(asc(returnItems.variantId));

		const explicitByItem = new Map<string, string[]>();
		for (const explicit of input.items ?? []) {
			if (explicitByItem.has(explicit.returnItemId)) {
				throw new ServiceError(
					"BAD_REQUEST",
					"Each return item may list units once",
				);
			}
			if (new Set(explicit.unitIds).size !== explicit.unitIds.length) {
				throw new ServiceError(
					"BAD_REQUEST",
					"A unit may appear only once per return item",
				);
			}
			explicitByItem.set(explicit.returnItemId, explicit.unitIds);
		}
		const itemIds = new Set(items.map((item) => item.id));
		for (const returnItemId of explicitByItem.keys()) {
			if (!itemIds.has(returnItemId)) {
				throw new ServiceError(
					"BAD_REQUEST",
					"Return item does not belong to this return",
				);
			}
		}

		const modes = await trackingModesByVariant(
			tx,
			items.map((item) => item.variantId),
		);

		for (const item of items) {
			const explicit = explicitByItem.get(item.id);
			const mode = modes.get(item.variantId);
			// Lock the inventory row before units, matching every other flow.
			const restocks = item.restock && item.condition === "SELLABLE";
			const stock = restocks
				? await ensureAndLockInventory(tx, item.variantId, row.branchId)
				: null;

			// Active sale links are the only source of returned units. They
			// may outlive a switch to QUANTITY tracking, so they decide unit
			// handling even when the variant is no longer SERIALIZED.
			const activeLinks = await tx
				.select({ unit: garmentUnits })
				.from(saleItemUnits)
				.innerJoin(
					garmentUnits,
					eq(garmentUnits.id, saleItemUnits.garmentUnitId),
				)
				.where(
					and(
						eq(saleItemUnits.saleItemId, item.saleItemId),
						isNull(saleItemUnits.releasedAt),
					),
				)
				.orderBy(asc(garmentUnits.receivedAt), asc(garmentUnits.serial));
			const activeIds = activeLinks.map((link) => link.unit.id);

			if (mode !== "SERIALIZED" && activeIds.length === 0) {
				if (explicit && explicit.length > 0) {
					throw new ServiceError(
						"BAD_REQUEST",
						"Unit ids only apply to serialized variants",
					);
				}
			} else {
				let chosen: string[];
				if (explicit) {
					if (explicit.length !== item.quantity) {
						throw new ServiceError(
							"BAD_REQUEST",
							"Return quantity must equal the number of units",
						);
					}
					const activeSet = new Set(activeIds);
					for (const unitId of explicit) {
						if (!activeSet.has(unitId)) {
							throw new ServiceError(
								"BAD_REQUEST",
								"A unit does not belong to this sale item",
							);
						}
					}
					chosen = explicit;
				} else {
					if (activeIds.length < item.quantity) {
						throw new ServiceError(
							"CONFLICT",
							`Only ${activeIds.length} unit(s) remain for this sale item`,
						);
					}
					chosen = activeIds.slice(0, item.quantity);
				}

				const units = await lockUnitsByIds(tx, chosen);
				for (const unit of units) {
					if (unit.status !== "SOLD") {
						throw new ServiceError(
							"CONFLICT",
							`Returned unit ${unit.serial} is in status ${unit.status}`,
						);
					}
				}

				const now = new Date();
				await tx.insert(returnItemUnits).values(
					units.map((unit) => ({
						returnItemId: item.id,
						garmentUnitId: unit.id,
						// The return claim ends as soon as the garment is
						// received: the row is history, not an active holder.
						releasedAt: now,
					})),
				);
				await tx
					.update(saleItemUnits)
					.set({ releasedAt: now })
					.where(
						and(
							eq(saleItemUnits.saleItemId, item.saleItemId),
							inArray(saleItemUnits.garmentUnitId, chosen),
							isNull(saleItemUnits.releasedAt),
						),
					);

				if (restocks) {
					await tx
						.update(garmentUnits)
						.set({ status: "IN_STOCK", soldAt: null })
						.where(inArray(garmentUnits.id, chosen));
				} else if (item.condition === "DAMAGED") {
					await tx
						.update(garmentUnits)
						.set({ status: "DAMAGED" })
						.where(inArray(garmentUnits.id, chosen));
				}
				// Sellable but non-restocked: the unit stays SOLD (closed and
				// outside the sellable pool), matching the stock projection.
			}

			if (!stock) {
				continue;
			}
			await tx
				.update(inventory)
				.set({ quantityOnHand: stock.quantityOnHand + item.quantity })
				.where(eq(inventory.id, stock.id));

			await tx.insert(stockMovements).values({
				variantId: item.variantId,
				branchId: row.branchId,
				quantityDelta: item.quantity,
				movementType: "ADJUSTMENT",
				reasonCode: "RETURN_RESTOCK",
				referenceType: "RETURN",
				referenceId: row.id,
				actorUserId: input.actorUserId,
				note: row.reference,
			});
		}

		const now = new Date();
		await tx
			.update(returns)
			.set({
				status: "RECEIVED",
				receivedAt: now,
				processedByUserId: input.actorUserId,
			})
			.where(eq(returns.id, row.id));
		await recordHistory(tx, {
			returnId: row.id,
			fromStatus: row.status,
			toStatus: "RECEIVED",
			actorUserId: input.actorUserId,
			reason: input.reason?.trim() || "Return received",
		});
		return await loadReturnDetail(tx, row.id);
	});
}

type RefundAllocation = {
	payment: typeof payments.$inferSelect;
	amountMinor: number;
};

/**
 * Complete the return: allocate the refund across the original successful
 * payments (loyalty tender first, then payment order), restore redeemed
 * points and reverse earned points with compensating ledger entries. Repeat
 * calls return the stored result without creating rows.
 */
export async function completeReturn(
	db: Database,
	input: { returnId: string; actorUserId: string; reason?: string | null },
): Promise<ReturnDetail> {
	return await db.transaction(async (tx) => {
		const row = await lockReturn(tx, input.returnId);
		if (row.status === "COMPLETED") {
			return await loadReturnDetail(tx, row.id);
		}
		if (row.status !== "RECEIVED") {
			throw new ServiceError(
				"CONFLICT",
				`Cannot complete a return in status ${row.status}`,
			);
		}

		const items = await tx
			.select()
			.from(returnItems)
			.where(eq(returnItems.returnId, row.id));
		const refundTotalMinor = items.reduce(
			(sum, item) => sum + item.refundMinor,
			0,
		);

		const [sale] = await tx
			.select()
			.from(sales)
			.where(eq(sales.id, row.saleId))
			.for("update");
		if (!sale) {
			throw new ServiceError("NOT_FOUND", "Sale not found");
		}

		const paymentRows = await tx
			.select()
			.from(payments)
			.where(
				and(eq(payments.saleId, row.saleId), eq(payments.status, "SUCCEEDED")),
			);
		paymentRows.sort((a, b) => {
			const loyaltyRank = (method: string) => (method === "LOYALTY" ? 0 : 1);
			const rank = loyaltyRank(a.method) - loyaltyRank(b.method);
			return rank !== 0 ? rank : a.createdAt.getTime() - b.createdAt.getTime();
		});

		const existingRefunds = await tx
			.select({
				paymentId: refunds.paymentId,
				provider: refunds.provider,
				providerReference: refunds.providerReference,
				amountMinor: refunds.amountMinor,
			})
			.from(refunds)
			.where(and(eq(refunds.saleId, row.saleId), ne(refunds.status, "FAILED")));

		const refundedByPayment = new Map<string, number>();
		const usedProviderReferences = new Set<string>();
		for (const refund of existingRefunds) {
			if (refund.paymentId) {
				refundedByPayment.set(
					refund.paymentId,
					(refundedByPayment.get(refund.paymentId) ?? 0) + refund.amountMinor,
				);
			}
			if (refund.provider && refund.providerReference) {
				usedProviderReferences.add(
					`${refund.provider}:${refund.providerReference}`,
				);
			}
		}

		const allocations: RefundAllocation[] = [];
		let remaining = refundTotalMinor;
		for (const payment of paymentRows) {
			if (remaining <= 0) {
				break;
			}
			const already = refundedByPayment.get(payment.id) ?? 0;
			const capacity = payment.amountMinor - already;
			if (capacity <= 0) {
				continue;
			}
			const amountMinor = Math.min(remaining, capacity);
			allocations.push({ payment, amountMinor });
			remaining -= amountMinor;
		}
		if (remaining > 0) {
			throw new ServiceError(
				"CONFLICT",
				"Refund exceeds the amount still refundable on the original payments",
			);
		}

		// Restore redeemed loyalty tender proportionally to the refund.
		let restoredPoints = 0;
		let loyaltyAccountId: string | null = null;
		let loyaltyPaymentId: string | null = null;
		for (const allocation of allocations) {
			if (allocation.payment.method !== "LOYALTY") {
				continue;
			}
			const [redeem] = await tx
				.select()
				.from(loyaltyTransactions)
				.where(
					and(
						eq(loyaltyTransactions.paymentId, allocation.payment.id),
						eq(loyaltyTransactions.type, "REDEEM"),
					),
				);
			if (!redeem) {
				continue;
			}
			loyaltyAccountId = redeem.accountId;
			loyaltyPaymentId = allocation.payment.id;
			const [restored] = await tx
				.select({
					total: sql<number>`coalesce(sum(${loyaltyTransactions.pointsDelta}), 0)::int`,
				})
				.from(loyaltyTransactions)
				.where(
					and(
						eq(loyaltyTransactions.paymentId, allocation.payment.id),
						eq(loyaltyTransactions.type, "ADJUST"),
						like(loyaltyTransactions.idempotencyKey, "RETURN_LOYALTY:%"),
					),
				);
			const redeemedPoints = -redeem.pointsDelta;
			const alreadyRestored = restored?.total ?? 0;
			const available = Math.max(0, redeemedPoints - alreadyRestored);
			const proportional =
				allocation.amountMinor === allocation.payment.amountMinor
					? available
					: Math.floor(
							(redeemedPoints * allocation.amountMinor) /
								allocation.payment.amountMinor,
						);
			restoredPoints += Math.max(0, Math.min(available, proportional));
		}

		// Reverse the points earned on the refunded amount.
		let reversePoints = 0;
		let reverseAccountId: string | null = null;
		const [earned] = await tx
			.select()
			.from(loyaltyTransactions)
			.where(
				and(
					eq(loyaltyTransactions.saleId, row.saleId),
					eq(loyaltyTransactions.type, "EARN"),
				),
			);
		if (earned) {
			reverseAccountId = earned.accountId;
			const reversedRows = await tx
				.select({ pointsDelta: loyaltyTransactions.pointsDelta })
				.from(loyaltyTransactions)
				.where(
					and(
						eq(loyaltyTransactions.saleId, row.saleId),
						eq(loyaltyTransactions.type, "REVERSE"),
					),
				);
			const alreadyReversed = reversedRows.reduce(
				(sum, entry) => sum - entry.pointsDelta,
				0,
			);
			const remainingAward = Math.max(0, earned.pointsDelta - alreadyReversed);
			const proportional =
				sale.totalMinor > 0
					? Math.floor(
							(earned.pointsDelta * refundTotalMinor) / sale.totalMinor,
						)
					: 0;
			const fullReturn = refundTotalMinor >= sale.totalMinor;
			reversePoints = Math.min(
				remainingAward,
				fullReturn ? remainingAward : proportional,
			);
		}

		const now = new Date();
		for (const allocation of allocations) {
			const { payment, amountMinor } = allocation;
			const isLoyalty = payment.method === "LOYALTY";
			const isCard = payment.method === "CARD";
			// Card refunds are pending manual reconciliation and keep the
			// provider reference. It is unique per provider transaction, so a
			// later refund of the same payment is linked by payment_id only.
			let providerReference: string | null = null;
			if (isCard && payment.providerReference) {
				const key = `${payment.provider}:${payment.providerReference}`;
				if (!usedProviderReferences.has(key)) {
					providerReference = payment.providerReference;
					usedProviderReferences.add(key);
				}
			}
			await tx.insert(refunds).values({
				returnId: row.id,
				saleId: row.saleId,
				paymentId: payment.id,
				method: payment.method,
				amountMinor,
				status: isCard ? "PENDING" : "SUCCEEDED",
				provider: isLoyalty ? "LOYALTY" : (payment.provider ?? "MANUAL"),
				providerReference,
				idempotencyKey: `REFUND:${row.id}:${payment.id}`,
				processedByUserId: input.actorUserId,
				paidAt: isCard ? null : now,
			});
		}

		const accountId = loyaltyAccountId ?? reverseAccountId;
		if (accountId && (restoredPoints > 0 || reversePoints > 0)) {
			const [account] = await tx
				.select()
				.from(loyaltyAccounts)
				.where(eq(loyaltyAccounts.id, accountId))
				.for("update");
			if (account) {
				let balance = account.pointsBalance;
				if (restoredPoints > 0) {
					const balanceAfter = balance + restoredPoints;
					await tx.insert(loyaltyTransactions).values({
						accountId,
						saleId: row.saleId,
						paymentId: loyaltyPaymentId,
						type: "ADJUST",
						pointsDelta: restoredPoints,
						balanceAfter,
						reason: `Loyalty tender restored on return ${row.reference}`,
						actorUserId: input.actorUserId,
						idempotencyKey: `RETURN_LOYALTY:${row.id}`,
					});
					balance = balanceAfter;
				}
				if (reversePoints > 0) {
					// Never spend held points or drive the balance negative;
					// note any shortfall.
					const actual = Math.min(
						reversePoints,
						Math.max(0, balance - account.pointsHeld),
					);
					if (actual > 0) {
						const shortfall = reversePoints - actual;
						const balanceAfter = balance - actual;
						await tx.insert(loyaltyTransactions).values({
							accountId,
							saleId: row.saleId,
							type: "REVERSE",
							pointsDelta: -actual,
							balanceAfter,
							reason:
								shortfall > 0
									? `Reversed earned points on return ${row.reference} (shortfall ${shortfall}: points already spent)`
									: `Reversed earned points on return ${row.reference}`,
							actorUserId: input.actorUserId,
							idempotencyKey: `RETURN_REVERSE:${row.id}`,
						});
						balance = balanceAfter;
					}
				}
				await tx
					.update(loyaltyAccounts)
					.set({ pointsBalance: balance, updatedAt: now })
					.where(eq(loyaltyAccounts.id, accountId));
			}
		}

		await tx
			.update(returns)
			.set({
				status: "COMPLETED",
				completedAt: now,
				processedByUserId: input.actorUserId,
			})
			.where(eq(returns.id, row.id));
		await recordHistory(tx, {
			returnId: row.id,
			fromStatus: row.status,
			toStatus: "COMPLETED",
			actorUserId: input.actorUserId,
			reason: input.reason?.trim() || "Return completed and refunded",
		});

		return await loadReturnDetail(tx, row.id);
	});
}

export async function cancelReturn(
	db: Database,
	input: {
		returnId: string;
		actorUserId: string;
		reason?: string | null;
		/** Customers may only cancel their own REQUESTED return. */
		byCustomer?: boolean;
	},
): Promise<ReturnDetail> {
	return await db.transaction(async (tx) => {
		const row = await lockReturn(tx, input.returnId);
		if (row.status === "CANCELLED") {
			return await loadReturnDetail(tx, row.id);
		}
		if (input.byCustomer) {
			if (row.status !== "REQUESTED") {
				throw new ServiceError(
					"CONFLICT",
					"Only a requested return can be cancelled by the customer",
				);
			}
			if (
				row.requestedByUserId &&
				row.requestedByUserId !== input.actorUserId
			) {
				throw new ServiceError("FORBIDDEN", "You did not request this return");
			}
		} else if (row.status === "COMPLETED") {
			throw new ServiceError(
				"CONFLICT",
				"A completed return cannot be cancelled",
			);
		}

		const now = new Date();
		await tx
			.update(returns)
			.set({
				status: "CANCELLED",
				cancelledAt: now,
				processedByUserId: input.actorUserId,
			})
			.where(eq(returns.id, row.id));
		await recordHistory(tx, {
			returnId: row.id,
			fromStatus: row.status,
			toStatus: "CANCELLED",
			actorUserId: input.actorUserId,
			reason: input.reason?.trim() || "Return cancelled",
		});
		return await loadReturnDetail(tx, row.id);
	});
}

/* ------------------------------------------------------------------ */
/* Reads                                                               */
/* ------------------------------------------------------------------ */

async function listReturns(
	db: Database,
	input: ListReturnsInput & { customerProfileId?: string },
): Promise<ReturnSummary[]> {
	const conditions = [];
	if (input.customerProfileId) {
		conditions.push(eq(returns.customerProfileId, input.customerProfileId));
	}
	if (input.branchId) {
		conditions.push(eq(returns.branchId, input.branchId));
	} else if (input.branchIds !== "all") {
		if (input.branchIds.length === 0) {
			return [];
		}
		conditions.push(inArray(returns.branchId, input.branchIds));
	}
	if (input.status) {
		conditions.push(eq(returns.status, input.status));
	}
	if (input.saleId) {
		conditions.push(eq(returns.saleId, input.saleId));
	}

	const rows = await db
		.select({
			ret: returns,
			saleReference: sales.reference,
			branchName: branches.name,
			customerFullName: customerProfiles.fullName,
		})
		.from(returns)
		.innerJoin(sales, eq(sales.id, returns.saleId))
		.innerJoin(branches, eq(branches.id, returns.branchId))
		.leftJoin(
			customerProfiles,
			eq(customerProfiles.id, returns.customerProfileId),
		)
		.where(conditions.length === 0 ? undefined : and(...conditions))
		.orderBy(desc(returns.createdAt))
		.limit(input.limit)
		.offset(input.offset);

	if (rows.length === 0) {
		return [];
	}

	const ids = rows.map((row) => row.ret.id);
	const itemTotals = await db
		.select({
			returnId: returnItems.returnId,
			quantity: sql<number>`coalesce(sum(${returnItems.quantity}), 0)::int`,
			refundMinor: sql<number>`coalesce(sum(${returnItems.refundMinor}), 0)::bigint`,
		})
		.from(returnItems)
		.where(inArray(returnItems.returnId, ids))
		.groupBy(returnItems.returnId);
	const totalsById = new Map(itemTotals.map((row) => [row.returnId, row]));

	return rows.map((row) => ({
		...row.ret,
		saleReference: row.saleReference,
		branchName: row.branchName,
		customerFullName: row.customerFullName,
		itemQuantity: Number(totalsById.get(row.ret.id)?.quantity ?? 0),
		refundTotalMinor: Number(totalsById.get(row.ret.id)?.refundMinor ?? 0),
	}));
}

export async function listBranchReturns(db: Database, input: ListReturnsInput) {
	return await listReturns(db, input);
}

export async function getReturn(db: Database, returnId: string) {
	return await loadReturnDetail(db, returnId);
}

export async function listMyReturns(
	db: Database,
	userId: string,
	options: { limit: number; offset: number } = { limit: 50, offset: 0 },
): Promise<ReturnSummary[]> {
	const [profile] = await db
		.select({ id: customerProfiles.id })
		.from(customerProfiles)
		.where(eq(customerProfiles.userId, userId));
	if (!profile) {
		return [];
	}
	return await listReturns(db, {
		customerProfileId: profile.id,
		branchIds: "all",
		limit: options.limit,
		offset: options.offset,
	});
}
