import { randomUUID } from "node:crypto";
import type { Database } from "@jamcas-boutique/db";
import { user } from "@jamcas-boutique/db/schema/auth";
import { branches, branchSettings } from "@jamcas-boutique/db/schema/branches";
import {
	productImages,
	products,
	productVariants,
} from "@jamcas-boutique/db/schema/catalogue";
import { customerProfiles } from "@jamcas-boutique/db/schema/customers";
import {
	inventory,
	stockMovements,
} from "@jamcas-boutique/db/schema/inventory";
import {
	appointments,
	reservationAllocations,
	reservationItems,
	reservationPayments,
	reservationStatusHistory,
	reservations,
} from "@jamcas-boutique/db/schema/reservations";
import {
	paymentEvents,
	payments,
	saleItems,
	saleStatusHistory,
	sales,
} from "@jamcas-boutique/db/schema/sales";
import {
	garmentUnits,
	reservationAllocationUnits,
	saleItemUnits,
} from "@jamcas-boutique/db/schema/units";
import {
	and,
	asc,
	desc,
	eq,
	inArray,
	isNotNull,
	isNull,
	lte,
	sql,
} from "drizzle-orm";
import { recordForProfileBestEffort } from "./engagement";
import { ServiceError } from "./errors";
import type { Transaction } from "./inventory";
import {
	commitHeldPoints,
	earnForSale,
	holdPointsForSale,
	redeemForSale,
	releaseHeldPoints,
} from "./loyalty";
import {
	branchStaffUserIds,
	customerProfileUserId,
	notify,
} from "./notifications";
import type { PaymentProvider } from "./payments";
import {
	lockAvailableUnits,
	lockUnitsByIds,
	trackingModesByVariant,
} from "./unit-allocation";

/**
 * Sales, POS, online checkout and payments (FR-09..FR-11, FR-15; S-001..S-009).
 *
 * Concurrency policy:
 * - inventory rows are always locked in variant-id order;
 * - a sale row is locked before any status transition, so expiry, payment
 *   confirmation and cancellation release/consume a hold exactly once;
 * - checkout idempotency keys are serialised with a transaction advisory lock
 *   so a retried POS request cannot deduct stock twice.
 */

export type SaleRow = typeof sales.$inferSelect;
export type SaleItemRow = typeof saleItems.$inferSelect;
export type PaymentRow = typeof payments.$inferSelect;
export type SaleStatus = SaleRow["status"];
export type SaleChannel = SaleRow["channel"];
export type PaymentMethod = PaymentRow["method"];

export type SaleItemInput = { variantId: string; quantity: number };
export type PosPaymentInput = { method: PaymentMethod; amountMinor: number };

export type CreatePosSaleInput = {
	branchId: string;
	idempotencyKey: string;
	items: SaleItemInput[];
	payments: PosPaymentInput[];
	customerProfileId?: string | null;
	reservationId?: string | null;
	discountMinor?: number;
	discountReason?: string | null;
	notes?: string | null;
	actorUserId: string;
	/** Points to redeem as LOYALTY tender; requires a customer profile (L-004). */
	loyaltyPoints?: number;
	/** OWNER/MANAGER may exceed the branch discount ceiling (S-007). */
	canExceedDiscountLimit?: boolean;
};

export type AddPosPaymentInput = {
	saleId: string;
	method: PaymentMethod;
	amountMinor: number;
	idempotencyKey: string;
	actorUserId: string;
};

export type CreateOnlineCheckoutInput = {
	customerUserId: string;
	branchId: string;
	items: SaleItemInput[];
	fullName?: string | null;
	phone?: string | null;
	notes?: string | null;
	idempotencyKey?: string;
	callbackUrl?: string;
	provider: PaymentProvider;
	/** Points to reserve for the payment hold; requires a customer account (L-004). */
	loyaltyPoints?: number;
};

export type ConfirmOnlinePaymentInput = {
	reference: string;
	providerReference?: string;
	eventId?: string;
	provider: PaymentProvider;
};

export type ConfirmOnlinePaymentOutcome =
	"CONFIRMED" | "ALREADY_CONFIRMED" | "IGNORED" | "PENDING" | "FAILED";

export type ConfirmOnlinePaymentResult = {
	sale: SaleRow;
	outcome: ConfirmOnlinePaymentOutcome;
	paymentId: string | null;
};

export type CancelSaleInput = {
	saleId: string;
	actorUserId: string;
	reason?: string | null;
};

export type CompleteSaleInput = {
	saleId: string;
	actorUserId: string;
};

export type ListSalesInput = {
	branchIds: "all" | string[];
	branchId?: string;
	status?: SaleStatus;
	channel?: SaleChannel;
	limit: number;
	offset: number;
};

export type SaleItemUnitDetail = {
	id: string;
	serial: string;
	status: (typeof garmentUnits.$inferSelect)["status"];
	releasedAt: Date | null;
};

export type SaleItemDetail = SaleItemRow & {
	units?: SaleItemUnitDetail[];
	/** Storefront slug of the current product, for linking from a sale. */
	productSlug: string | null;
	/** Primary product image (first by sort order when none is primary). */
	image: { secureUrl: string; altText: string | null } | null;
};

export type SaleDetail = SaleRow & {
	branch: { id: string; name: string };
	customerProfile: {
		id: string;
		userId: string;
		fullName: string | null;
		phone: string | null;
	} | null;
	items: SaleItemDetail[];
	payments: PaymentRow[];
	history: Array<typeof saleStatusHistory.$inferSelect>;
};

type QueryExecutor = Database | Transaction;

type ResolvedLine = {
	variantId: string;
	quantity: number;
	unitPriceMinor: number;
	sku: string;
	productName: string;
	size: string | null;
	colour: string | null;
};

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

function saleReference(date: string): string {
	return `SALE-${date}-${randomUUID().slice(0, 8).toUpperCase()}`;
}

async function loadBranchSettings(
	executor: QueryExecutor,
	branchId: string,
): Promise<typeof branchSettings.$inferSelect> {
	const [branch] = await executor
		.select({ id: branches.id, active: branches.active })
		.from(branches)
		.where(eq(branches.id, branchId));

	if (!branch) {
		throw new ServiceError("NOT_FOUND", "Branch not found");
	}
	if (!branch.active) {
		throw new ServiceError("BAD_REQUEST", "Branch is inactive");
	}

	const [settings] = await executor
		.select()
		.from(branchSettings)
		.where(eq(branchSettings.branchId, branchId));

	if (!settings) {
		throw new ServiceError("NOT_FOUND", "Branch settings are not configured");
	}
	return settings;
}

function assertItems(items: SaleItemInput[]) {
	if (items.length === 0) {
		throw new ServiceError("BAD_REQUEST", "A sale needs at least one item");
	}
	if (
		items.some((item) => !Number.isInteger(item.quantity) || item.quantity <= 0)
	) {
		throw new ServiceError(
			"BAD_REQUEST",
			"Sale item quantities must be positive integers",
		);
	}
	const variantIds = items.map((item) => item.variantId);
	if (new Set(variantIds).size !== variantIds.length) {
		throw new ServiceError(
			"BAD_REQUEST",
			"Each variant may appear only once per sale",
		);
	}
}

function assertPayments(paymentsInput: PosPaymentInput[]) {
	for (const payment of paymentsInput) {
		if (!Number.isInteger(payment.amountMinor) || payment.amountMinor <= 0) {
			throw new ServiceError(
				"BAD_REQUEST",
				"Payment amounts must be positive integers",
			);
		}
	}
}

async function loadLines(
	executor: QueryExecutor,
	items: SaleItemInput[],
): Promise<ResolvedLine[]> {
	const rows = await executor
		.select({
			variant: productVariants,
			product: products,
		})
		.from(productVariants)
		.innerJoin(products, eq(products.id, productVariants.productId))
		.where(
			inArray(
				productVariants.id,
				items.map((item) => item.variantId),
			),
		);

	const byId = new Map(rows.map((row) => [row.variant.id, row]));

	return items.map((item) => {
		const row = byId.get(item.variantId);
		if (!row) {
			throw new ServiceError(
				"NOT_FOUND",
				`Variant ${item.variantId} not found`,
			);
		}
		if (!row.variant.active || !row.product.active) {
			throw new ServiceError(
				"BAD_REQUEST",
				`Variant ${row.variant.sku} is not active`,
			);
		}
		return {
			variantId: item.variantId,
			quantity: item.quantity,
			unitPriceMinor:
				row.variant.priceOverrideMinor ?? row.product.basePriceMinor,
			sku: row.variant.sku,
			productName: row.product.name,
			size: row.variant.size,
			colour: row.variant.colour,
		};
	});
}

/** Lock the inventory rows for `variantIds` in variant order (deadlock-safe). */
async function lockInventoryRows(
	tx: Transaction,
	branchId: string,
	variantIds: string[],
) {
	const rows = await tx
		.select()
		.from(inventory)
		.where(
			and(
				eq(inventory.branchId, branchId),
				inArray(inventory.variantId, variantIds),
			),
		)
		.orderBy(asc(inventory.variantId))
		.for("update");

	const byVariant = new Map(rows.map((row) => [row.variantId, row]));
	for (const variantId of variantIds) {
		if (!byVariant.has(variantId)) {
			throw new ServiceError(
				"CONFLICT",
				`No inventory for variant ${variantId} at this branch`,
			);
		}
	}
	return byVariant;
}

async function recordHistory(
	tx: Transaction,
	input: {
		saleId: string;
		fromStatus: SaleStatus | null;
		toStatus: SaleStatus;
		actorUserId: string | null;
		reason?: string | null;
	},
) {
	await tx.insert(saleStatusHistory).values({
		saleId: input.saleId,
		fromStatus: input.fromStatus,
		toStatus: input.toStatus,
		actorUserId: input.actorUserId,
		reason: input.reason ?? null,
	});
}

async function loadSaleItems(
	executor: QueryExecutor,
	saleId: string,
): Promise<SaleItemRow[]> {
	return await executor
		.select()
		.from(saleItems)
		.where(eq(saleItems.saleId, saleId))
		.orderBy(asc(saleItems.skuSnapshot));
}

/** Unit ids of a sale item's still-active links, in unit-id order. */
async function activeSaleUnitIds(tx: Transaction, saleItemId: string) {
	const links = await tx
		.select({ unitId: saleItemUnits.garmentUnitId })
		.from(saleItemUnits)
		.where(
			and(
				eq(saleItemUnits.saleItemId, saleItemId),
				isNull(saleItemUnits.releasedAt),
			),
		)
		.orderBy(asc(saleItemUnits.garmentUnitId));
	return links.map((link) => link.unitId);
}

/** End every active unit link of a sale item (release, cancel, return). */
async function releaseSaleUnitLinks(tx: Transaction, saleItemId: string) {
	await tx
		.update(saleItemUnits)
		.set({ releasedAt: new Date() })
		.where(
			and(
				eq(saleItemUnits.saleItemId, saleItemId),
				isNull(saleItemUnits.releasedAt),
			),
		);
}

/** Map lookup that fails loudly instead of returning undefined. */
function required<K, V>(map: Map<K, V>, key: K, message: string): V {
	const value = map.get(key);
	if (value === undefined) {
		throw new ServiceError("CONFLICT", message);
	}
	return value;
}

/** Format KES minor units by integer arithmetic only (P-001). */
function formatMinor(amountMinor: number): string {
	const units = Math.trunc(amountMinor / 100);
	const cents = Math.abs(amountMinor % 100)
		.toString()
		.padStart(2, "0");
	return `KES ${units}.${cents}`;
}

/** Inbox notice for the sale's customer, if it has a profile (N-002). */
async function notifySaleCustomer(
	tx: Transaction,
	sale: { id: string; customerProfileId: string | null },
	entry: {
		type: "SALE_PAID" | "SALE_COMPLETED" | "PAYMENT_RECEIVED";
		title: string;
		body: string;
		dedupeKey: string;
	},
): Promise<void> {
	if (!sale.customerProfileId) {
		return;
	}
	const userId = await customerProfileUserId(tx, sale.customerProfileId);
	if (!userId) {
		return;
	}
	await notify(tx, [
		{
			recipientUserId: userId,
			type: entry.type,
			title: entry.title,
			body: entry.body,
			entityType: "SALE",
			entityId: sale.id,
			dedupeKey: entry.dedupeKey,
		},
	]);
}

/** Branch staff notice for a paid online sale (N-002). */
async function notifyStaffNewOnlineSale(
	tx: Transaction,
	sale: { id: string; reference: string; branchId: string },
): Promise<void> {
	const staffIds = await branchStaffUserIds(tx, sale.branchId, [
		"OWNER",
		"MANAGER",
		"SALES",
	]);
	await notify(
		tx,
		staffIds.map((userId) => ({
			recipientUserId: userId,
			type: "STAFF_NEW_ONLINE_SALE" as const,
			title: "New online sale",
			body: `Online sale ${sale.reference} was paid and is ready to prepare.`,
			entityType: "SALE",
			entityId: sale.id,
			dedupeKey: `STAFF_NEW_ONLINE_SALE:${sale.id}:${userId}`,
		})),
	);
}

/**
 * Record SALE_COMPLETED after the sale transaction commits (E-002). Best
 * effort: engagement tracking must never fail a completed sale.
 */
async function recordSaleCompleted(
	db: Database,
	sale: { status: SaleStatus; customerProfileId: string | null },
) {
	if (sale.status !== "COMPLETED" || !sale.customerProfileId) {
		return;
	}
	await recordForProfileBestEffort(db, {
		customerProfileId: sale.customerProfileId,
		eventType: "SALE_COMPLETED",
	});
}

/**
 * Consume an online hold: on-hand and reserved both decrease, with a SALE
 * stock movement per line. Callers must hold the sale row lock and have
 * verified the sale is still PENDING_PAYMENT.
 */
async function consumeHold(
	tx: Transaction,
	sale: SaleRow,
	actorUserId: string | null,
) {
	const items = await loadSaleItems(tx, sale.id);
	const rows = await lockInventoryRows(
		tx,
		sale.branchId,
		items.map((item) => item.variantId),
	);
	const modes = await trackingModesByVariant(
		tx,
		items.map((item) => item.variantId),
	);

	for (const item of items) {
		const row = rows.get(item.variantId);
		if (!row) {
			throw new ServiceError("CONFLICT", "Inventory row is missing");
		}
		if (row.quantityReserved < item.quantity) {
			throw new ServiceError(
				"CONFLICT",
				`Reserved stock for variant ${item.variantId} is lower than the held quantity`,
			);
		}
		if (row.quantityOnHand < item.quantity) {
			throw new ServiceError(
				"CONFLICT",
				`Insufficient stock for variant ${item.variantId}`,
			);
		}

		const unitIds = await activeSaleUnitIds(tx, item.id);
		if (modes.get(item.variantId) === "SERIALIZED" || unitIds.length > 0) {
			if (unitIds.length !== item.quantity) {
				throw new ServiceError(
					"CONFLICT",
					"Held unit count does not match the sale item quantity",
				);
			}
			const units = await lockUnitsByIds(tx, unitIds);
			for (const unit of units) {
				if (unit.status !== "RESERVED") {
					throw new ServiceError(
						"CONFLICT",
						`Held unit ${unit.serial} is in status ${unit.status}`,
					);
				}
			}
			// The sale keeps the link active forever: it is the unit's final
			// holder until a return releases it.
			await tx
				.update(garmentUnits)
				.set({ status: "SOLD", soldAt: new Date() })
				.where(
					inArray(
						garmentUnits.id,
						units.map((unit) => unit.id),
					),
				);
		}

		await tx
			.update(inventory)
			.set({
				quantityOnHand: row.quantityOnHand - item.quantity,
				quantityReserved: row.quantityReserved - item.quantity,
			})
			.where(eq(inventory.id, row.id));

		await tx.insert(stockMovements).values({
			variantId: item.variantId,
			branchId: sale.branchId,
			quantityDelta: -item.quantity,
			movementType: "SALE",
			reasonCode: "SALE",
			referenceType: "SALE",
			referenceId: sale.id,
			actorUserId,
			note: sale.reference,
		});
	}
}

/**
 * Release an online hold exactly once. Callers hold the sale row lock and
 * only call this while the sale is still PENDING_PAYMENT.
 */
async function releaseHold(tx: Transaction, sale: SaleRow) {
	const items = await loadSaleItems(tx, sale.id);
	const rows = await lockInventoryRows(
		tx,
		sale.branchId,
		items.map((item) => item.variantId),
	);
	const modes = await trackingModesByVariant(
		tx,
		items.map((item) => item.variantId),
	);

	for (const item of items) {
		const row = rows.get(item.variantId);
		if (!row) {
			throw new ServiceError("CONFLICT", "Inventory row is missing");
		}
		if (row.quantityReserved < item.quantity) {
			throw new ServiceError(
				"CONFLICT",
				`Reserved stock for variant ${item.variantId} is lower than the held quantity`,
			);
		}

		const unitIds = await activeSaleUnitIds(tx, item.id);
		if (modes.get(item.variantId) === "SERIALIZED" || unitIds.length > 0) {
			if (unitIds.length !== item.quantity) {
				throw new ServiceError(
					"CONFLICT",
					"Held unit count does not match the sale item quantity",
				);
			}
			const units = await lockUnitsByIds(tx, unitIds);
			for (const unit of units) {
				if (unit.status !== "RESERVED") {
					throw new ServiceError(
						"CONFLICT",
						`Held unit ${unit.serial} is in status ${unit.status}`,
					);
				}
			}
			await tx
				.update(garmentUnits)
				.set({ status: "IN_STOCK" })
				.where(
					inArray(
						garmentUnits.id,
						units.map((unit) => unit.id),
					),
				);
			await releaseSaleUnitLinks(tx, item.id);
		}

		await tx
			.update(inventory)
			.set({ quantityReserved: row.quantityReserved - item.quantity })
			.where(eq(inventory.id, row.id));
	}
}

/**
 * Release points held by an online checkout exactly once. Callers hold the
 * sale row lock and only call this during a PENDING_PAYMENT -> EXPIRED or
 * CANCELLED transition.
 */
async function releaseLoyaltyHold(tx: Transaction, sale: SaleRow) {
	if (sale.loyaltyPointsRequested <= 0) {
		return;
	}
	if (!sale.customerProfileId) {
		throw new ServiceError(
			"CONFLICT",
			"Loyalty hold is missing its customer profile",
		);
	}
	await releaseHeldPoints(tx, {
		customerProfileId: sale.customerProfileId,
		points: sale.loyaltyPointsRequested,
	});
}

/**
 * Restore on-hand stock for a cancelled, unpaid POS sale. This is not a
 * customer return (those are deferred, P-005); the sale never completed, so
 * the movement is an audited ADJUSTMENT with a cancellation reason.
 */
async function restorePosStock(
	tx: Transaction,
	sale: SaleRow,
	actorUserId: string,
) {
	const items = await loadSaleItems(tx, sale.id);
	const rows = await lockInventoryRows(
		tx,
		sale.branchId,
		items.map((item) => item.variantId),
	);
	const modes = await trackingModesByVariant(
		tx,
		items.map((item) => item.variantId),
	);

	for (const item of items) {
		const row = rows.get(item.variantId);
		if (!row) {
			throw new ServiceError("CONFLICT", "Inventory row is missing");
		}

		const unitIds = await activeSaleUnitIds(tx, item.id);
		if (modes.get(item.variantId) === "SERIALIZED" || unitIds.length > 0) {
			if (unitIds.length !== item.quantity) {
				throw new ServiceError(
					"CONFLICT",
					"Sold unit count does not match the sale item quantity",
				);
			}
			const units = await lockUnitsByIds(tx, unitIds);
			for (const unit of units) {
				if (unit.status !== "SOLD") {
					throw new ServiceError(
						"CONFLICT",
						`Sold unit ${unit.serial} is in status ${unit.status}`,
					);
				}
			}
			await tx
				.update(garmentUnits)
				.set({ status: "IN_STOCK", soldAt: null })
				.where(
					inArray(
						garmentUnits.id,
						units.map((unit) => unit.id),
					),
				);
			await releaseSaleUnitLinks(tx, item.id);
		}

		await tx
			.update(inventory)
			.set({ quantityOnHand: row.quantityOnHand + item.quantity })
			.where(eq(inventory.id, row.id));

		await tx.insert(stockMovements).values({
			variantId: item.variantId,
			branchId: sale.branchId,
			quantityDelta: item.quantity,
			movementType: "ADJUSTMENT",
			reasonCode: "SALE_CANCELLED",
			referenceType: "SALE",
			referenceId: sale.id,
			actorUserId,
			note: `Unpaid sale ${sale.reference} cancelled`,
		});
	}
}

/**
 * Convert a reservation into a sale (S-008): consume its held allocations
 * instead of releasing them, then mark the reservation COMPLETED. Callers
 * must run inside the sale transaction.
 *
 * A PAID priority fee is returned so the caller can apply it as tender once
 * the sale total is known; the caller marks it CREDITED exactly once.
 */
async function convertReservation(
	tx: Transaction,
	input: {
		reservationId: string;
		branchId: string;
		actorUserId: string;
	},
) {
	const [reservation] = await tx
		.select()
		.from(reservations)
		.where(eq(reservations.id, input.reservationId))
		.for("update");

	if (!reservation) {
		throw new ServiceError("NOT_FOUND", "Reservation not found");
	}

	let priorityPayment: typeof reservationPayments.$inferSelect | null = null;
	if (reservation.priorityFeeStatus === "PAID") {
		const [paidPriority] = await tx
			.select()
			.from(reservationPayments)
			.where(
				and(
					eq(reservationPayments.reservationId, reservation.id),
					eq(reservationPayments.status, "SUCCEEDED"),
				),
			)
			.orderBy(desc(reservationPayments.createdAt))
			.limit(1)
			.for("update");
		priorityPayment = paidPriority ?? null;
	}

	const [appointment] = await tx
		.select()
		.from(appointments)
		.where(eq(appointments.id, reservation.appointmentId));

	if (!appointment || appointment.branchId !== input.branchId) {
		throw new ServiceError(
			"BAD_REQUEST",
			"Reservation does not belong to this branch",
		);
	}

	if (reservation.status !== "CONFIRMED" && reservation.status !== "READY") {
		throw new ServiceError(
			"CONFLICT",
			`Cannot convert a reservation in status ${reservation.status}`,
		);
	}

	const allocations = await tx
		.select({
			allocationId: reservationAllocations.id,
			quantity: reservationAllocations.quantity,
			inventoryId: reservationAllocations.inventoryId,
			variantId: inventory.variantId,
		})
		.from(reservationAllocations)
		.innerJoin(
			reservationItems,
			eq(reservationItems.id, reservationAllocations.reservationItemId),
		)
		.innerJoin(inventory, eq(inventory.id, reservationAllocations.inventoryId))
		.where(
			and(
				eq(reservationItems.reservationId, reservation.id),
				isNull(reservationAllocations.releasedAt),
			),
		)
		.orderBy(asc(inventory.variantId));

	if (allocations.length === 0) {
		throw new ServiceError(
			"CONFLICT",
			"Reservation has no held stock to convert",
		);
	}

	const locked = await tx
		.select()
		.from(inventory)
		.where(
			inArray(
				inventory.id,
				allocations.map((allocation) => allocation.inventoryId),
			),
		)
		.orderBy(asc(inventory.variantId))
		.for("update");
	const lockedById = new Map(locked.map((row) => [row.id, row]));

	for (const allocation of allocations) {
		const row = lockedById.get(allocation.inventoryId);
		if (!row) {
			throw new ServiceError("CONFLICT", "Inventory row is missing");
		}
		if (row.quantityReserved < allocation.quantity) {
			throw new ServiceError(
				"CONFLICT",
				"Reserved stock is lower than the reservation allocation",
			);
		}
		await tx
			.update(inventory)
			.set({ quantityReserved: row.quantityReserved - allocation.quantity })
			.where(eq(inventory.id, row.id));
	}

	// Move the physical units from the reservation to the sale: the unit
	// becomes SOLD and its reservation link is released. The sale link is
	// inserted by the caller once sale_items exist.
	const allocationIds = allocations.map(
		(allocation) => allocation.allocationId,
	);
	const unitLinks = await tx
		.select({
			allocationId: reservationAllocationUnits.allocationId,
			unitId: reservationAllocationUnits.garmentUnitId,
		})
		.from(reservationAllocationUnits)
		.where(
			and(
				inArray(reservationAllocationUnits.allocationId, allocationIds),
				isNull(reservationAllocationUnits.releasedAt),
			),
		)
		.orderBy(asc(reservationAllocationUnits.garmentUnitId));
	const consumedUnitsByVariant = new Map<string, string[]>();
	if (unitLinks.length > 0) {
		const variantByAllocation = new Map(
			allocations.map((allocation) => [
				allocation.allocationId,
				allocation.variantId,
			]),
		);
		const units = await lockUnitsByIds(
			tx,
			unitLinks.map((link) => link.unitId),
		);
		for (const unit of units) {
			if (unit.status !== "RESERVED") {
				throw new ServiceError(
					"CONFLICT",
					`Reservation unit ${unit.serial} is in status ${unit.status}`,
				);
			}
		}
		await tx
			.update(garmentUnits)
			.set({ status: "SOLD", soldAt: new Date() })
			.where(
				inArray(
					garmentUnits.id,
					units.map((unit) => unit.id),
				),
			);
		await tx
			.update(reservationAllocationUnits)
			.set({ releasedAt: new Date() })
			.where(
				and(
					inArray(reservationAllocationUnits.allocationId, allocationIds),
					isNull(reservationAllocationUnits.releasedAt),
				),
			);
		for (const link of unitLinks) {
			const variantId = required(
				variantByAllocation,
				link.allocationId,
				"Reservation allocation is missing its variant",
			);
			const list = consumedUnitsByVariant.get(variantId) ?? [];
			list.push(link.unitId);
			consumedUnitsByVariant.set(variantId, list);
		}
	}

	await tx
		.update(reservationAllocations)
		.set({ releasedAt: new Date() })
		.where(
			inArray(
				reservationAllocations.id,
				allocations.map((allocation) => allocation.allocationId),
			),
		);

	await tx
		.update(reservationItems)
		.set({ status: "CONSUMED" })
		.where(
			and(
				eq(reservationItems.reservationId, reservation.id),
				eq(reservationItems.status, "ALLOCATED"),
			),
		);

	await tx
		.update(reservations)
		.set({ status: "COMPLETED" })
		.where(eq(reservations.id, reservation.id));

	await tx
		.update(appointments)
		.set({ status: "COMPLETED" })
		.where(eq(appointments.id, appointment.id));

	await tx.insert(reservationStatusHistory).values({
		reservationId: reservation.id,
		fromStatus: reservation.status,
		toStatus: "COMPLETED",
		actorUserId: input.actorUserId,
		reason: "Reservation converted to a sale",
	});

	return { priorityPayment, consumedUnitsByVariant };
}

/* ------------------------------------------------------------------ */
/* Reads                                                               */
/* ------------------------------------------------------------------ */

/** Sale lines with their physical units (active and released links). */
async function loadSaleItemDetails(
	executor: QueryExecutor,
	saleId: string,
): Promise<SaleItemDetail[]> {
	const items = await loadSaleItems(executor, saleId);
	if (items.length === 0) {
		return [];
	}
	const unitRows = await executor
		.select({
			saleItemId: saleItemUnits.saleItemId,
			unit: garmentUnits,
			releasedAt: saleItemUnits.releasedAt,
		})
		.from(saleItemUnits)
		.innerJoin(garmentUnits, eq(garmentUnits.id, saleItemUnits.garmentUnitId))
		.where(
			inArray(
				saleItemUnits.saleItemId,
				items.map((item) => item.id),
			),
		)
		.orderBy(asc(garmentUnits.serial));
	const unitsByItem = Map.groupBy(unitRows, (row) => row.saleItemId);

	// Current product slug and primary image per variant, so sale detail
	// views can show the piece (and link to it) without a second lookup.
	// Snapshots above stay authoritative for name/price/variant.
	const productRows = await executor
		.select({
			variantId: productVariants.id,
			productId: productVariants.productId,
			slug: products.slug,
		})
		.from(productVariants)
		.innerJoin(products, eq(products.id, productVariants.productId))
		.where(
			inArray(
				productVariants.id,
				items.map((item) => item.variantId),
			),
		);
	const productByVariant = new Map(
		productRows.map((row) => [row.variantId, row]),
	);
	const productIds = [...new Set(productRows.map((row) => row.productId))];
	const imageRows =
		productIds.length === 0
			? []
			: await executor
					.select({
						productId: productImages.productId,
						secureUrl: productImages.secureUrl,
						altText: productImages.altText,
						isPrimary: productImages.isPrimary,
					})
					.from(productImages)
					.where(inArray(productImages.productId, productIds))
					.orderBy(asc(productImages.sortOrder), asc(productImages.createdAt));
	const imagesByProduct = Map.groupBy(imageRows, (row) => row.productId);

	return items.map((item) => {
		const product = productByVariant.get(item.variantId);
		const images = product
			? (imagesByProduct.get(product.productId) ?? [])
			: [];
		const primary = images.find((image) => image.isPrimary) ?? images[0];
		return {
			...item,
			productSlug: product?.slug ?? null,
			image: primary
				? { secureUrl: primary.secureUrl, altText: primary.altText }
				: null,
			units: (unitsByItem.get(item.id) ?? []).map((entry) => ({
				id: entry.unit.id,
				serial: entry.unit.serial,
				status: entry.unit.status,
				releasedAt: entry.releasedAt,
			})),
		};
	});
}

async function loadSaleDetail(
	executor: QueryExecutor,
	saleId: string,
): Promise<SaleDetail> {
	const [row] = await executor
		.select({
			sale: sales,
			branch: { id: branches.id, name: branches.name },
			customer: {
				id: customerProfiles.id,
				userId: customerProfiles.userId,
				fullName: customerProfiles.fullName,
				phone: customerProfiles.phone,
			},
		})
		.from(sales)
		.innerJoin(branches, eq(branches.id, sales.branchId))
		.leftJoin(
			customerProfiles,
			eq(customerProfiles.id, sales.customerProfileId),
		)
		.where(eq(sales.id, saleId));

	if (!row) {
		throw new ServiceError("NOT_FOUND", "Sale not found");
	}

	const [items, paymentRows, history] = await Promise.all([
		loadSaleItemDetails(executor, saleId),
		executor
			.select()
			.from(payments)
			.where(eq(payments.saleId, saleId))
			.orderBy(asc(payments.createdAt)),
		executor
			.select()
			.from(saleStatusHistory)
			.where(eq(saleStatusHistory.saleId, saleId))
			.orderBy(asc(saleStatusHistory.createdAt)),
	]);

	return {
		...row.sale,
		branch: row.branch,
		customerProfile: row.customer?.id ? row.customer : null,
		items,
		payments: paymentRows,
		history,
	};
}

export async function getSale(db: Database, saleId: string) {
	return await loadSaleDetail(db, saleId);
}

export async function getSaleByReference(db: Database, reference: string) {
	const [row] = await db
		.select({ id: sales.id })
		.from(sales)
		.where(eq(sales.reference, reference));
	if (!row) {
		throw new ServiceError("NOT_FOUND", "Sale not found");
	}
	return await loadSaleDetail(db, row.id);
}

async function listSales(
	db: Database,
	input: ListSalesInput & { customerProfileId?: string },
): Promise<SaleDetail[]> {
	const conditions = [];

	if (input.customerProfileId) {
		conditions.push(eq(sales.customerProfileId, input.customerProfileId));
	}

	if (input.branchId) {
		conditions.push(eq(sales.branchId, input.branchId));
	} else if (input.branchIds !== "all") {
		if (input.branchIds.length === 0) {
			return [];
		}
		conditions.push(inArray(sales.branchId, input.branchIds));
	}

	if (input.status) {
		conditions.push(eq(sales.status, input.status));
	}
	if (input.channel) {
		conditions.push(eq(sales.channel, input.channel));
	}

	const rows = await db
		.select({ id: sales.id })
		.from(sales)
		.where(conditions.length === 0 ? undefined : and(...conditions))
		.orderBy(desc(sales.createdAt))
		.limit(input.limit)
		.offset(input.offset);

	return await Promise.all(rows.map((row) => loadSaleDetail(db, row.id)));
}

export async function listBranchSales(db: Database, input: ListSalesInput) {
	return await listSales(db, input);
}

export async function listCustomerSales(
	db: Database,
	userId: string,
	options: { limit: number; offset: number } = { limit: 50, offset: 0 },
) {
	const [profile] = await db
		.select({ id: customerProfiles.id })
		.from(customerProfiles)
		.where(eq(customerProfiles.userId, userId));

	if (!profile) {
		return [];
	}

	return await listSales(db, {
		customerProfileId: profile.id,
		branchIds: "all",
		limit: options.limit,
		offset: options.offset,
	});
}

/* ------------------------------------------------------------------ */
/* POS                                                                 */
/* ------------------------------------------------------------------ */

export async function createPosSale(
	db: Database,
	input: CreatePosSaleInput,
): Promise<SaleDetail> {
	assertItems(input.items);
	assertPayments(input.payments);

	let recordCompletedEvent = false;
	const detail = await db.transaction(async (tx) => {
		// Serialise retries of the same request so stock is deducted once.
		await tx.execute(
			sql`select pg_advisory_xact_lock(hashtext('sale-idempotency'), hashtext(${input.idempotencyKey}))`,
		);

		const [existing] = await tx
			.select({ id: sales.id })
			.from(sales)
			.where(eq(sales.idempotencyKey, input.idempotencyKey));
		if (existing) {
			return await loadSaleDetail(tx, existing.id);
		}
		const settings = await loadBranchSettings(tx, input.branchId);
		const sorted = [...input.items].sort((a, b) =>
			a.variantId.localeCompare(b.variantId),
		);
		const lines = await loadLines(tx, sorted);

		let priorityPayment: typeof reservationPayments.$inferSelect | null = null;
		let consumedUnitsByVariant = new Map<string, string[]>();
		if (input.reservationId) {
			const conversion = await convertReservation(tx, {
				reservationId: input.reservationId,
				branchId: input.branchId,
				actorUserId: input.actorUserId,
			});
			priorityPayment = conversion.priorityPayment;
			consumedUnitsByVariant = conversion.consumedUnitsByVariant;
		}

		const inventoryRows = await lockInventoryRows(
			tx,
			input.branchId,
			sorted.map((item) => item.variantId),
		);
		const trackingModes = await trackingModesByVariant(
			tx,
			sorted.map((item) => item.variantId),
		);

		const subtotalMinor = lines.reduce(
			(sum, line) => sum + line.unitPriceMinor * line.quantity,
			0,
		);
		const discountMinor = input.discountMinor ?? 0;
		if (!Number.isInteger(discountMinor) || discountMinor < 0) {
			throw new ServiceError(
				"BAD_REQUEST",
				"Discount must be a non-negative integer",
			);
		}
		if (discountMinor > subtotalMinor) {
			throw new ServiceError("BAD_REQUEST", "Discount exceeds the subtotal");
		}
		if (discountMinor > 0) {
			if (!input.discountReason?.trim()) {
				throw new ServiceError(
					"BAD_REQUEST",
					"A reason is required for every discount",
				);
			}
			const exceedsLimit =
				discountMinor * 100 > settings.maxDiscountPercent * subtotalMinor;
			if (exceedsLimit && !input.canExceedDiscountLimit) {
				throw new ServiceError(
					"FORBIDDEN",
					`Discount exceeds the branch limit of ${settings.maxDiscountPercent}%`,
				);
			}
		}

		const totalMinor = subtotalMinor - discountMinor;
		// The priority fee is tender capped at the sale total; it never earns
		// loyalty points and is applied at most once per reservation payment.
		const priorityCreditMinor = priorityPayment
			? Math.min(priorityPayment.amountMinor, totalMinor)
			: 0;
		const tenderedMinor = input.payments.reduce(
			(sum, payment) => sum + payment.amountMinor,
			0,
		);
		if (tenderedMinor + priorityCreditMinor > totalMinor) {
			throw new ServiceError("BAD_REQUEST", "Payments exceed the sale total");
		}

		const loyaltyPoints = input.loyaltyPoints ?? 0;
		if (!Number.isInteger(loyaltyPoints) || loyaltyPoints < 0) {
			throw new ServiceError(
				"BAD_REQUEST",
				"Loyalty points must be a non-negative integer",
			);
		}
		const customerProfileId = input.customerProfileId ?? null;
		if (loyaltyPoints > 0 && !customerProfileId) {
			throw new ServiceError(
				"BAD_REQUEST",
				"Loyalty redemption requires a customer profile",
			);
		}

		for (const line of lines) {
			const row = inventoryRows.get(line.variantId);
			if (!row) {
				throw new ServiceError("CONFLICT", "Inventory row is missing");
			}
			if (row.quantityOnHand - row.quantityReserved < line.quantity) {
				throw new ServiceError(
					"CONFLICT",
					`Insufficient available stock for variant ${line.sku}`,
				);
			}
		}

		const now = new Date();
		if (priorityPayment) {
			await tx
				.update(reservationPayments)
				.set({ status: "CREDITED", creditedAt: now })
				.where(eq(reservationPayments.id, priorityPayment.id));
			await tx
				.update(reservations)
				.set({ priorityFeeStatus: "CREDITED" })
				.where(eq(reservations.id, priorityPayment.reservationId));
		}

		const [sale] = await tx
			.insert(sales)
			.values({
				reference: saleReference(localDate(now, settings.timezone)),
				idempotencyKey: input.idempotencyKey,
				channel: "POS",
				branchId: input.branchId,
				customerProfileId: input.customerProfileId ?? null,
				createdByUserId: input.actorUserId,
				status: "PENDING_PAYMENT",
				subtotalMinor,
				discountMinor,
				totalMinor,
				amountPaidMinor: tenderedMinor + priorityCreditMinor,
				priorityCreditMinor,
				discountReason: input.discountReason?.trim() ?? null,
				notes: input.notes ?? null,
			})
			.returning();
		if (!sale) {
			throw new ServiceError("CONFLICT", "Sale could not be created");
		}
		// Only a newly created POS sale may emit its completion event; a
		// retry with the same idempotency key returns the stored sale.
		recordCompletedEvent = true;

		const saleItemRows = await tx
			.insert(saleItems)
			.values(
				lines.map((line) => ({
					saleId: sale.id,
					variantId: line.variantId,
					quantity: line.quantity,
					unitPriceMinor: line.unitPriceMinor,
					discountMinor: 0,
					lineTotalMinor: line.unitPriceMinor * line.quantity,
					skuSnapshot: line.sku,
					productNameSnapshot: line.productName,
					sizeSnapshot: line.size,
					colourSnapshot: line.colour,
				})),
			)
			.returning();
		const saleItemByVariant = new Map(
			saleItemRows.map((row) => [row.variantId, row]),
		);

		for (const variantId of consumedUnitsByVariant.keys()) {
			if (!saleItemByVariant.has(variantId)) {
				throw new ServiceError(
					"BAD_REQUEST",
					"A reservation unit does not belong to any sale item",
				);
			}
		}

		// Serialized lines are backed by physical units: converted reservation
		// units are already SOLD, the rest are locked IN_STOCK and sold here.
		for (const line of lines) {
			if (trackingModes.get(line.variantId) !== "SERIALIZED") {
				continue;
			}
			const saleItem = saleItemByVariant.get(line.variantId);
			if (!saleItem) {
				throw new ServiceError("CONFLICT", "Sale item could not be stored");
			}
			const converted = consumedUnitsByVariant.get(line.variantId) ?? [];
			if (converted.length > line.quantity) {
				throw new ServiceError(
					"BAD_REQUEST",
					"The reservation holds more units than this sale line",
				);
			}
			const remaining = line.quantity - converted.length;
			const allocated =
				remaining > 0
					? await lockAvailableUnits(tx, {
							variantId: line.variantId,
							branchId: input.branchId,
							quantity: remaining,
							label: "in-stock units to sell",
						})
					: [];
			if (allocated.length > 0) {
				await tx
					.update(garmentUnits)
					.set({ status: "SOLD", soldAt: now })
					.where(
						inArray(
							garmentUnits.id,
							allocated.map((unit) => unit.id),
						),
					);
			}
			const unitIds = [...converted, ...allocated.map((unit) => unit.id)];
			if (unitIds.length > 0) {
				await tx.insert(saleItemUnits).values(
					unitIds.map((unitId) => ({
						saleItemId: saleItem.id,
						garmentUnitId: unitId,
					})),
				);
			}
		}

		for (const line of lines) {
			const row = inventoryRows.get(line.variantId);
			if (!row) {
				throw new ServiceError("CONFLICT", "Inventory row is missing");
			}
			await tx
				.update(inventory)
				.set({ quantityOnHand: row.quantityOnHand - line.quantity })
				.where(eq(inventory.id, row.id));

			await tx.insert(stockMovements).values({
				variantId: line.variantId,
				branchId: input.branchId,
				quantityDelta: -line.quantity,
				movementType: "SALE",
				reasonCode: "SALE",
				referenceType: "SALE",
				referenceId: sale.id,
				actorUserId: input.actorUserId,
				note: sale.reference,
			});
		}

		if (input.payments.length > 0) {
			await tx.insert(payments).values(
				input.payments.map((payment, index) => ({
					saleId: sale.id,
					method: payment.method,
					status: "SUCCEEDED" as const,
					amountMinor: payment.amountMinor,
					provider: "MANUAL",
					idempotencyKey: `${input.idempotencyKey}:payment:${index}`,
					receivedByUserId: input.actorUserId,
					paidAt: now,
				})),
			);
		}

		let amountPaidMinor = tenderedMinor + priorityCreditMinor;
		if (loyaltyPoints > 0 && customerProfileId) {
			const loyaltyMinor = await redeemForSale(tx, {
				saleId: sale.id,
				customerProfileId,
				saleTotalMinor: totalMinor,
				points: loyaltyPoints,
				actorUserId: input.actorUserId,
			});
			amountPaidMinor += loyaltyMinor;
		}

		const fullyPaid = amountPaidMinor === totalMinor;
		await tx
			.update(sales)
			.set({
				status: fullyPaid ? "COMPLETED" : "PENDING_PAYMENT",
				completedAt: fullyPaid ? now : null,
			})
			.where(eq(sales.id, sale.id));

		await recordHistory(tx, {
			saleId: sale.id,
			fromStatus: null,
			toStatus: "PENDING_PAYMENT",
			actorUserId: input.actorUserId,
			reason: "POS sale created",
		});
		if (fullyPaid) {
			await recordHistory(tx, {
				saleId: sale.id,
				fromStatus: "PENDING_PAYMENT",
				toStatus: "PAID",
				actorUserId: input.actorUserId,
				reason: "POS payment recorded",
			});
			await recordHistory(tx, {
				saleId: sale.id,
				fromStatus: "PAID",
				toStatus: "COMPLETED",
				actorUserId: input.actorUserId,
				reason: "POS sale completed",
			});
			await earnForSale(tx, sale.id);
		}

		return await loadSaleDetail(tx, sale.id);
	});

	if (recordCompletedEvent) {
		await recordSaleCompleted(db, detail);
	}
	return detail;
}

/**
 * Record another POS payment. Stock was deducted when the sale was created,
 * so this only settles the balance and moves the sale to COMPLETED.
 */
export async function addPosPayment(
	db: Database,
	input: AddPosPaymentInput,
): Promise<SaleDetail> {
	if (!Number.isInteger(input.amountMinor) || input.amountMinor <= 0) {
		throw new ServiceError(
			"BAD_REQUEST",
			"Payment amount must be a positive integer",
		);
	}
	if (input.method === "LOYALTY") {
		throw new ServiceError(
			"BAD_REQUEST",
			"Loyalty points can only be redeemed when creating a POS sale",
		);
	}

	let recordCompletedEvent = false;
	const detail = await db.transaction(async (tx) => {
		await tx.execute(
			sql`select pg_advisory_xact_lock(hashtext('sale-payment'), hashtext(${input.idempotencyKey}))`,
		);

		const [existingPayment] = await tx
			.select()
			.from(payments)
			.where(eq(payments.idempotencyKey, input.idempotencyKey));
		if (existingPayment) {
			if (existingPayment.saleId !== input.saleId) {
				throw new ServiceError(
					"CONFLICT",
					"Idempotency key belongs to another sale",
				);
			}
			return await loadSaleDetail(tx, input.saleId);
		}

		const [sale] = await tx
			.select()
			.from(sales)
			.where(eq(sales.id, input.saleId))
			.for("update");
		if (!sale) {
			throw new ServiceError("NOT_FOUND", "Sale not found");
		}
		if (sale.channel !== "POS") {
			throw new ServiceError(
				"BAD_REQUEST",
				"Only POS sales accept recorded payments",
			);
		}
		if (sale.status === "CANCELLED" || sale.status === "EXPIRED") {
			throw new ServiceError(
				"CONFLICT",
				`Cannot pay a sale in status ${sale.status}`,
			);
		}
		if (sale.status === "PAID" || sale.status === "COMPLETED") {
			throw new ServiceError("CONFLICT", "Sale is already settled");
		}
		if (sale.amountPaidMinor + input.amountMinor > sale.totalMinor) {
			throw new ServiceError(
				"BAD_REQUEST",
				"Payment would exceed the outstanding balance",
			);
		}

		const now = new Date();
		const [payment] = await tx
			.insert(payments)
			.values({
				saleId: sale.id,
				method: input.method,
				status: "SUCCEEDED",
				amountMinor: input.amountMinor,
				provider: "MANUAL",
				idempotencyKey: input.idempotencyKey,
				receivedByUserId: input.actorUserId,
				paidAt: now,
			})
			.returning();
		if (!payment) {
			throw new ServiceError("CONFLICT", "Payment could not be recorded");
		}

		const amountPaidMinor = sale.amountPaidMinor + input.amountMinor;
		const fullyPaid = amountPaidMinor === sale.totalMinor;

		await tx
			.update(sales)
			.set({
				amountPaidMinor,
				status: fullyPaid ? "COMPLETED" : "PENDING_PAYMENT",
				completedAt: fullyPaid ? now : null,
			})
			.where(eq(sales.id, sale.id));

		if (fullyPaid) {
			await recordHistory(tx, {
				saleId: sale.id,
				fromStatus: "PENDING_PAYMENT",
				toStatus: "PAID",
				actorUserId: input.actorUserId,
				reason: "POS balance settled",
			});
			await recordHistory(tx, {
				saleId: sale.id,
				fromStatus: "PAID",
				toStatus: "COMPLETED",
				actorUserId: input.actorUserId,
				reason: "POS sale completed",
			});
			await earnForSale(tx, sale.id);
			recordCompletedEvent = true;
		}

		await notifySaleCustomer(tx, sale, {
			type: "PAYMENT_RECEIVED",
			title: "Payment received",
			body: `We received ${formatMinor(input.amountMinor)} for sale ${sale.reference}.`,
			dedupeKey: `PAYMENT_RECEIVED:${payment.id}`,
		});

		return await loadSaleDetail(tx, sale.id);
	});

	if (recordCompletedEvent) {
		await recordSaleCompleted(db, detail);
	}
	return detail;
}

/* ------------------------------------------------------------------ */
/* Online checkout and payment confirmation                            */
/* ------------------------------------------------------------------ */

export async function createOnlineCheckout(
	db: Database,
	input: CreateOnlineCheckoutInput,
): Promise<{
	sale: SaleDetail;
	authorizationUrl: string | null;
	reference: string;
	providerReference: string;
}> {
	assertItems(input.items);

	const checkout = await db.transaction(async (tx) => {
		const settings = await loadBranchSettings(tx, input.branchId);
		const sorted = [...input.items].sort((a, b) =>
			a.variantId.localeCompare(b.variantId),
		);
		const lines = await loadLines(tx, sorted);
		const inventoryRows = await lockInventoryRows(
			tx,
			input.branchId,
			sorted.map((item) => item.variantId),
		);
		const trackingModes = await trackingModesByVariant(
			tx,
			sorted.map((item) => item.variantId),
		);

		const heldUnitsByVariant = new Map<
			string,
			Array<typeof garmentUnits.$inferSelect>
		>();
		for (const line of lines) {
			const row = inventoryRows.get(line.variantId);
			if (!row) {
				throw new ServiceError("CONFLICT", "Inventory row is missing");
			}
			if (row.quantityOnHand - row.quantityReserved < line.quantity) {
				throw new ServiceError(
					"CONFLICT",
					`Insufficient available stock for variant ${line.sku}`,
				);
			}
			if (trackingModes.get(line.variantId) === "SERIALIZED") {
				heldUnitsByVariant.set(
					line.variantId,
					await lockAvailableUnits(tx, {
						variantId: line.variantId,
						branchId: input.branchId,
						quantity: line.quantity,
						label: "in-stock units to hold",
					}),
				);
			}
		}

		const [profile] = await tx
			.insert(customerProfiles)
			.values({
				userId: input.customerUserId,
				fullName: input.fullName ?? null,
				phone: input.phone ?? null,
			})
			.onConflictDoUpdate({
				target: customerProfiles.userId,
				set: {
					...(input.fullName ? { fullName: input.fullName } : {}),
					...(input.phone ? { phone: input.phone } : {}),
					updatedAt: new Date(),
				},
			})
			.returning();
		if (!profile) {
			throw new ServiceError(
				"CONFLICT",
				"Customer profile could not be stored",
			);
		}

		const [account] = await tx
			.select({ email: user.email })
			.from(user)
			.where(eq(user.id, input.customerUserId));
		if (!account?.email) {
			throw new ServiceError("NOT_FOUND", "Customer account not found");
		}

		const now = new Date();
		const subtotalMinor = lines.reduce(
			(sum, line) => sum + line.unitPriceMinor * line.quantity,
			0,
		);

		const loyaltyPoints = input.loyaltyPoints ?? 0;
		if (!Number.isInteger(loyaltyPoints) || loyaltyPoints < 0) {
			throw new ServiceError(
				"BAD_REQUEST",
				"Loyalty points must be a non-negative integer",
			);
		}
		// Reserve points for the payment hold before the provider is charged,
		// so the same points cannot be spent by a second checkout (L-004).
		const loyaltyValueMinor =
			loyaltyPoints > 0
				? await holdPointsForSale(tx, {
						customerProfileId: profile.id,
						saleTotalMinor: subtotalMinor,
						points: loyaltyPoints,
					})
				: 0;

		const [sale] = await tx
			.insert(sales)
			.values({
				reference: saleReference(localDate(now, settings.timezone)),
				idempotencyKey: input.idempotencyKey ?? `ONLINE-${randomUUID()}`,
				channel: "ONLINE",
				branchId: input.branchId,
				customerProfileId: profile.id,
				createdByUserId: input.customerUserId,
				status: "PENDING_PAYMENT",
				subtotalMinor,
				totalMinor: subtotalMinor,
				loyaltyPointsRequested: loyaltyPoints,
				loyaltyValueMinor,
				expiresAt: new Date(
					now.getTime() + settings.onlineSaleHoldMinutes * 60_000,
				),
				notes: input.notes ?? null,
			})
			.returning();
		if (!sale) {
			throw new ServiceError("CONFLICT", "Sale could not be created");
		}

		const saleItemRows = await tx
			.insert(saleItems)
			.values(
				lines.map((line) => ({
					saleId: sale.id,
					variantId: line.variantId,
					quantity: line.quantity,
					unitPriceMinor: line.unitPriceMinor,
					discountMinor: 0,
					lineTotalMinor: line.unitPriceMinor * line.quantity,
					skuSnapshot: line.sku,
					productNameSnapshot: line.productName,
					sizeSnapshot: line.size,
					colourSnapshot: line.colour,
				})),
			)
			.returning();
		const saleItemByVariant = new Map(
			saleItemRows.map((row) => [row.variantId, row]),
		);

		// Holds keep the unit links active until payment succeeds or the hold
		// is released; the unit status distinguishes the two phases.
		for (const [variantId, units] of heldUnitsByVariant) {
			const saleItem = saleItemByVariant.get(variantId);
			if (!saleItem) {
				throw new ServiceError("CONFLICT", "Sale item could not be stored");
			}
			await tx
				.update(garmentUnits)
				.set({ status: "RESERVED" })
				.where(
					inArray(
						garmentUnits.id,
						units.map((unit) => unit.id),
					),
				);
			await tx.insert(saleItemUnits).values(
				units.map((unit) => ({
					saleItemId: saleItem.id,
					garmentUnitId: unit.id,
				})),
			);
		}

		for (const line of lines) {
			const row = inventoryRows.get(line.variantId);
			if (!row) {
				throw new ServiceError("CONFLICT", "Inventory row is missing");
			}
			await tx
				.update(inventory)
				.set({
					quantityReserved: row.quantityReserved + line.quantity,
				})
				.where(eq(inventory.id, row.id));
		}

		await recordHistory(tx, {
			saleId: sale.id,
			fromStatus: null,
			toStatus: "PENDING_PAYMENT",
			actorUserId: input.customerUserId,
			reason: "Online checkout created",
		});

		return {
			detail: await loadSaleDetail(tx, sale.id),
			email: account.email,
		};
	});

	// The provider only charges the non-loyalty tender; the sale total and
	// balance due stay the full merchandise total.
	const amountDueMinor = Math.max(
		0,
		checkout.detail.totalMinor - checkout.detail.loyaltyValueMinor,
	);

	const initialization = await input.provider.initialize({
		email: checkout.email,
		amountMinor: amountDueMinor,
		currency: "KES",
		reference: checkout.detail.reference,
		callbackUrl: input.callbackUrl,
	});

	return {
		sale: checkout.detail,
		authorizationUrl: initialization.authorizationUrl,
		reference: checkout.detail.reference,
		providerReference: initialization.providerReference,
	};
}

/**
 * Confirm an online payment exactly once. The sale row is locked and its
 * status re-checked inside the transaction; a repeated callback sees PAID and
 * returns idempotently, while an expired/cancelled sale is ignored.
 */
export async function confirmOnlinePayment(
	db: Database,
	input: ConfirmOnlinePaymentInput,
): Promise<ConfirmOnlinePaymentResult> {
	const [initial] = await db
		.select()
		.from(sales)
		.where(eq(sales.reference, input.reference));
	if (!initial) {
		throw new ServiceError("NOT_FOUND", "Sale not found");
	}
	if (initial.channel !== "ONLINE") {
		throw new ServiceError(
			"BAD_REQUEST",
			"Only online sales are confirmed by a payment provider",
		);
	}
	if (initial.status === "PAID" || initial.status === "COMPLETED") {
		return {
			sale: initial,
			outcome: "ALREADY_CONFIRMED",
			paymentId: null,
		};
	}
	if (initial.status === "EXPIRED" || initial.status === "CANCELLED") {
		return { sale: initial, outcome: "IGNORED", paymentId: null };
	}

	const verification = await input.provider.verify(input.reference);
	if (verification.status === "FAILED") {
		return { sale: initial, outcome: "FAILED", paymentId: null };
	}
	if (verification.status !== "SUCCEEDED") {
		return { sale: initial, outcome: "PENDING", paymentId: null };
	}
	const providerReference =
		input.providerReference ?? verification.providerReference;
	const paymentKey = input.eventId
		? `${input.provider.name}-EVENT-${input.eventId}`
		: `${input.provider.name}-PAYMENT-${providerReference}`;

	return await db.transaction(async (tx) => {
		const [sale] = await tx
			.select()
			.from(sales)
			.where(eq(sales.id, initial.id))
			.for("update");
		if (!sale) {
			throw new ServiceError("NOT_FOUND", "Sale not found");
		}
		if (sale.status === "PAID" || sale.status === "COMPLETED") {
			return {
				sale,
				outcome: "ALREADY_CONFIRMED" as const,
				paymentId: null,
			};
		}
		if (sale.status === "EXPIRED" || sale.status === "CANCELLED") {
			return { sale, outcome: "IGNORED" as const, paymentId: null };
		}

		// A held loyalty redemption reduces the amount the provider charges.
		if (verification.amountMinor !== sale.totalMinor - sale.loyaltyValueMinor) {
			throw new ServiceError(
				"CONFLICT",
				"Payment amount does not match the sale total",
			);
		}

		const [existingPayment] = await tx
			.select()
			.from(payments)
			.where(eq(payments.idempotencyKey, paymentKey));
		if (existingPayment) {
			if (existingPayment.saleId !== sale.id) {
				throw new ServiceError(
					"CONFLICT",
					"Payment idempotency key belongs to another sale",
				);
			}
			return {
				sale,
				outcome: "ALREADY_CONFIRMED" as const,
				paymentId: existingPayment.id,
			};
		}

		await consumeHold(tx, sale, null);

		// Commit the held redemption after the inventory lock: insert the
		// LOYALTY tender, debit the ledger and drop the hold. `earnForSale`
		// below excludes this tender, so points earn on the reduced amount only.
		if (sale.loyaltyPointsRequested > 0) {
			if (!sale.customerProfileId) {
				throw new ServiceError(
					"CONFLICT",
					"Loyalty hold is missing its customer profile",
				);
			}
			await commitHeldPoints(tx, {
				saleId: sale.id,
				saleReference: sale.reference,
				customerProfileId: sale.customerProfileId,
				points: sale.loyaltyPointsRequested,
				valueMinor: sale.loyaltyValueMinor,
				actorUserId: null,
			});
		}

		const now = new Date();
		const channel = verification.channel?.toLowerCase() ?? "";
		const [payment] = await tx
			.insert(payments)
			.values({
				saleId: sale.id,
				method:
					channel.includes("mobile") || channel.includes("mpesa")
						? "MPESA"
						: "CARD",
				status: "SUCCEEDED",
				amountMinor: sale.totalMinor - sale.loyaltyValueMinor,
				provider: input.provider.name,
				providerReference,
				idempotencyKey: paymentKey,
				paidAt: now,
			})
			.returning();
		if (!payment) {
			throw new ServiceError("CONFLICT", "Payment could not be recorded");
		}

		await tx
			.update(sales)
			.set({ amountPaidMinor: sale.totalMinor, status: "PAID" })
			.where(eq(sales.id, sale.id));

		await recordHistory(tx, {
			saleId: sale.id,
			fromStatus: sale.status,
			toStatus: "PAID",
			actorUserId: null,
			reason: `Online payment confirmed (${input.provider.name})`,
		});
		await earnForSale(tx, sale.id);
		await notifySaleCustomer(tx, sale, {
			type: "SALE_PAID",
			title: "Payment received",
			body: `We received your payment for sale ${sale.reference}. Your order is paid.`,
			dedupeKey: `SALE_PAID:${sale.id}`,
		});
		await notifyStaffNewOnlineSale(tx, sale);

		const [updated] = await tx
			.select()
			.from(sales)
			.where(eq(sales.id, sale.id));

		return {
			sale: updated ?? sale,
			outcome: "CONFIRMED" as const,
			paymentId: payment.id,
		};
	});
}

/**
 * Expire online holds whose deadline has passed. Each sale is processed in
 * its own transaction under a row lock and re-checked, so concurrent or
 * repeated runs release exactly once.
 */
export async function expireOnlineSales(
	db: Database,
	options: { now?: Date; limit?: number } = {},
): Promise<{ expired: number; skipped: number }> {
	const now = options.now ?? new Date();
	const candidates = await db
		.select({ id: sales.id })
		.from(sales)
		.where(
			and(
				eq(sales.channel, "ONLINE"),
				eq(sales.status, "PENDING_PAYMENT"),
				isNotNull(sales.expiresAt),
				lte(sales.expiresAt, now),
			),
		)
		.orderBy(asc(sales.expiresAt))
		.limit(options.limit ?? 500);

	let expired = 0;
	let skipped = 0;

	for (const candidate of candidates) {
		const didExpire = await db.transaction(async (tx) => {
			const [sale] = await tx
				.select()
				.from(sales)
				.where(eq(sales.id, candidate.id))
				.for("update");

			if (!sale) {
				return false;
			}
			if (
				sale.status !== "PENDING_PAYMENT" ||
				!sale.expiresAt ||
				sale.expiresAt.getTime() > now.getTime()
			) {
				return false;
			}

			await releaseHold(tx, sale);
			await releaseLoyaltyHold(tx, sale);
			await tx
				.update(sales)
				.set({ status: "EXPIRED" })
				.where(eq(sales.id, sale.id));
			await recordHistory(tx, {
				saleId: sale.id,
				fromStatus: sale.status,
				toStatus: "EXPIRED",
				actorUserId: null,
				reason: "Online hold expired",
			});

			return true;
		});

		if (didExpire) {
			expired += 1;
		} else {
			skipped += 1;
		}
	}

	return { expired, skipped };
}

/* ------------------------------------------------------------------ */
/* Lifecycle                                                           */
/* ------------------------------------------------------------------ */

/**
 * Cancel an unpaid sale. Online holds are released; an unpaid POS sale gets
 * its on-hand stock restored with an audited ADJUSTMENT. Paid sales cannot be
 * cancelled because returns/refunds are deferred (P-005, S-004).
 */
export async function cancelSale(db: Database, input: CancelSaleInput) {
	return await db.transaction(async (tx) => {
		const [sale] = await tx
			.select()
			.from(sales)
			.where(eq(sales.id, input.saleId))
			.for("update");
		if (!sale) {
			throw new ServiceError("NOT_FOUND", "Sale not found");
		}

		if (sale.status === "CANCELLED") {
			return { ...sale, alreadyCancelled: true };
		}
		if (sale.status === "PAID" || sale.status === "COMPLETED") {
			throw new ServiceError(
				"CONFLICT",
				"Paid sales cannot be cancelled; returns are deferred",
			);
		}
		if (sale.status !== "PENDING_PAYMENT") {
			throw new ServiceError(
				"CONFLICT",
				`Cannot cancel a sale in status ${sale.status}`,
			);
		}

		if (sale.channel === "ONLINE") {
			await releaseHold(tx, sale);
			await releaseLoyaltyHold(tx, sale);
		} else {
			await restorePosStock(tx, sale, input.actorUserId);
		}

		const now = new Date();
		await tx
			.update(sales)
			.set({ status: "CANCELLED", cancelledAt: now })
			.where(eq(sales.id, sale.id));
		await recordHistory(tx, {
			saleId: sale.id,
			fromStatus: sale.status,
			toStatus: "CANCELLED",
			actorUserId: input.actorUserId,
			reason: input.reason?.trim() || "Sale cancelled",
		});

		return {
			...sale,
			status: "CANCELLED" as const,
			cancelledAt: now,
			alreadyCancelled: false,
		};
	});
}

/** Staff marks a PAID online sale COMPLETED when the customer collects it. */
export async function completeSale(db: Database, input: CompleteSaleInput) {
	let recordCompletedEvent = false;
	const completedSale = await db.transaction(async (tx) => {
		const [sale] = await tx
			.select()
			.from(sales)
			.where(eq(sales.id, input.saleId))
			.for("update");
		if (!sale) {
			throw new ServiceError("NOT_FOUND", "Sale not found");
		}
		if (sale.status === "COMPLETED") {
			return sale;
		}
		if (sale.status !== "PAID") {
			throw new ServiceError(
				"CONFLICT",
				`Cannot complete a sale in status ${sale.status}`,
			);
		}

		const now = new Date();
		const [updated] = await tx
			.update(sales)
			.set({ status: "COMPLETED", completedAt: now })
			.where(eq(sales.id, sale.id))
			.returning();
		recordCompletedEvent = true;
		await recordHistory(tx, {
			saleId: sale.id,
			fromStatus: "PAID",
			toStatus: "COMPLETED",
			actorUserId: input.actorUserId,
			reason: "Sale collected",
		});
		if (!updated) {
			throw new ServiceError("CONFLICT", "Sale could not be completed");
		}
		await earnForSale(tx, sale.id);
		await notifySaleCustomer(tx, sale, {
			type: "SALE_COMPLETED",
			title: "Sale completed",
			body: `Sale ${sale.reference} is complete. Thank you for shopping with us.`,
			dedupeKey: `SALE_COMPLETED:${sale.id}`,
		});
		return updated;
	});

	if (recordCompletedEvent) {
		await recordSaleCompleted(db, completedSale);
	}
	return completedSale;
}
/** Latest provider event rows for a sale, for staff reconciliation screens. */
export async function listPaymentEvents(db: Database, saleId: string) {
	return await db
		.select()
		.from(paymentEvents)
		.where(eq(paymentEvents.saleId, saleId))
		.orderBy(desc(paymentEvents.createdAt));
}
