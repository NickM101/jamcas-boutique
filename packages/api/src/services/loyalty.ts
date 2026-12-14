import { randomUUID } from "node:crypto";
import type { Database } from "@jamcas-boutique/db";
import { customerProfiles } from "@jamcas-boutique/db/schema/customers";
import {
	loyaltyAccounts,
	loyaltyRules,
	loyaltyTransactions,
} from "@jamcas-boutique/db/schema/loyalty";
import { payments, sales } from "@jamcas-boutique/db/schema/sales";
import { and, desc, eq, gt, isNull, lte, or, sql } from "drizzle-orm";

import { ServiceError } from "./errors";
import type { Transaction } from "./inventory";

/**
 * Loyalty rules, ledger, earning, redemption, adjustments and reversals
 * (FR-12; L-001..L-005).
 *
 * Concurrency policy: loyalty_accounts is the serialisation point. Every
 * ledger mutation locks the account row with SELECT ... FOR UPDATE before it
 * reads the balance, so concurrent redemptions cannot overdraw the account and
 * the projection always equals the last ledger entry's balance_after.
 */

type QueryExecutor = Database | Transaction;

export type LoyaltyRule = typeof loyaltyRules.$inferSelect;
export type LoyaltyAccount = typeof loyaltyAccounts.$inferSelect;
export type LoyaltyTransaction = typeof loyaltyTransactions.$inferSelect;

export type RedemptionPreviewInput = {
	customerProfileId: string;
	saleTotalMinor: number;
	points: number;
};

export type RedemptionPreview = {
	points: number;
	valueMinor: number;
	maxRedeemablePoints: number;
	maxValueMinor: number;
	reason?: string;
};

export type RedeemForSaleInput = {
	saleId: string;
	customerProfileId: string;
	saleTotalMinor: number;
	points: number;
	actorUserId: string | null;
};

export type HoldPointsInput = {
	customerProfileId: string;
	saleTotalMinor: number;
	points: number;
};

export type CommitHeldPointsInput = {
	saleId: string;
	saleReference: string;
	customerProfileId: string;
	points: number;
	valueMinor: number;
	actorUserId: string | null;
};

export type ReleaseHeldPointsInput = {
	customerProfileId: string;
	points: number;
};

export type AdjustPointsInput = {
	customerProfileId: string;
	pointsDelta: number;
	reason: string;
	actorUserId: string | null;
};

export type ReverseSaleAwardInput = {
	saleId: string;
	reason: string;
	actorUserId: string | null;
};

/** Minor units per whole KES 100 used by the earning rate (L-002). */
const EARN_UNIT_MINOR = 10_000;

function assertPoints(points: number, label = "Points") {
	if (!Number.isInteger(points) || points < 0) {
		throw new ServiceError(
			"BAD_REQUEST",
			`${label} must be a non-negative integer`,
		);
	}
}

/**
 * The rule in force at `at`. When no rule window contains the instant (for
 * example a misconfigured future start date), fall back to the latest rule so
 * a sale is never blocked by policy date drift; callers that must not award
 * without a rule still handle `null`.
 */
export async function getActiveRule(
	executor: QueryExecutor,
	at: Date = new Date(),
): Promise<LoyaltyRule | null> {
	const [current] = await executor
		.select()
		.from(loyaltyRules)
		.where(
			and(
				lte(loyaltyRules.effectiveFrom, at),
				or(isNull(loyaltyRules.effectiveTo), gt(loyaltyRules.effectiveTo, at)),
			),
		)
		.orderBy(desc(loyaltyRules.effectiveFrom), desc(loyaltyRules.createdAt))
		.limit(1);
	if (current) {
		return current;
	}

	const [fallback] = await executor
		.select()
		.from(loyaltyRules)
		.orderBy(desc(loyaltyRules.effectiveFrom), desc(loyaltyRules.createdAt))
		.limit(1);
	return fallback ?? null;
}

/**
 * Fetch the account for a customer, creating it on first use, and lock it for
 * the rest of the transaction. Callers must already be in a transaction.
 */
export async function getOrCreateAccount(
	tx: Transaction,
	customerProfileId: string,
): Promise<LoyaltyAccount> {
	const [profile] = await tx
		.select({ id: customerProfiles.id })
		.from(customerProfiles)
		.where(eq(customerProfiles.id, customerProfileId));
	if (!profile) {
		throw new ServiceError("NOT_FOUND", "Customer profile not found");
	}

	await tx
		.insert(loyaltyAccounts)
		.values({ customerProfileId })
		.onConflictDoNothing({
			target: loyaltyAccounts.customerProfileId,
		});

	const [account] = await tx
		.select()
		.from(loyaltyAccounts)
		.where(eq(loyaltyAccounts.customerProfileId, customerProfileId))
		.for("update");
	if (!account) {
		throw new ServiceError("CONFLICT", "Loyalty account could not be created");
	}
	return account;
}

/** Signed-in customer's balance, the active rule and recent ledger entries. */
export async function getLoyaltySummary(db: Database, userId: string) {
	const rule = await getActiveRule(db);
	const [profile] = await db
		.select({ id: customerProfiles.id })
		.from(customerProfiles)
		.where(eq(customerProfiles.userId, userId));

	if (!profile) {
		return { pointsBalance: 0, rule, transactions: [] as LoyaltyTransaction[] };
	}

	const [account] = await db
		.select()
		.from(loyaltyAccounts)
		.where(eq(loyaltyAccounts.customerProfileId, profile.id));

	const transactions = account
		? await db
				.select()
				.from(loyaltyTransactions)
				.where(eq(loyaltyTransactions.accountId, account.id))
				.orderBy(desc(loyaltyTransactions.createdAt))
				.limit(20)
		: [];

	return {
		pointsBalance: account?.pointsBalance ?? 0,
		rule,
		transactions,
	};
}

/**
 * Pure preview computation shared by the signed-in query and the POS
 * preview. `availablePoints` already excludes points held by pending online
 * checkouts. The reason explains the first rule the request violates, if any.
 */
function buildRedemptionPreview(
	rule: LoyaltyRule | null,
	availablePoints: number,
	input: { saleTotalMinor: number; points: number },
): RedemptionPreview {
	if (!rule) {
		return {
			points: input.points,
			valueMinor: 0,
			maxRedeemablePoints: 0,
			maxValueMinor: 0,
			reason: "Loyalty rules are not configured",
		};
	}

	const maxValueMinor = Math.floor(
		(input.saleTotalMinor * rule.maxRedeemPercent) / 100,
	);
	const maxRedeemablePoints = Math.max(
		0,
		Math.min(
			availablePoints,
			Math.floor(maxValueMinor / rule.redeemValueMinorPerPoint),
		),
	);
	const valueMinor = input.points * rule.redeemValueMinorPerPoint;

	let reason: string | undefined;
	if (input.points < rule.minRedeemPoints) {
		reason = `At least ${rule.minRedeemPoints} points are required`;
	} else if (input.points > availablePoints) {
		reason = "Not enough points";
	} else if (valueMinor > maxValueMinor) {
		reason = `At most ${rule.maxRedeemPercent}% of the sale total can be paid with points`;
	}

	return {
		points: input.points,
		valueMinor,
		maxRedeemablePoints,
		maxValueMinor,
		...(reason ? { reason } : {}),
	};
}

function assertPreviewInput(input: { saleTotalMinor: number; points: number }) {
	assertPoints(input.points);
	if (!Number.isInteger(input.saleTotalMinor) || input.saleTotalMinor < 0) {
		throw new ServiceError(
			"BAD_REQUEST",
			"Sale total must be a non-negative integer",
		);
	}
}

/**
 * Compute what a redemption request would be worth without posting it. Points
 * held by pending online checkouts are not available.
 */
export async function previewRedemption(
	db: Database,
	input: RedemptionPreviewInput,
): Promise<RedemptionPreview> {
	assertPreviewInput(input);

	const rule = await getActiveRule(db);
	const [account] = await db
		.select()
		.from(loyaltyAccounts)
		.where(eq(loyaltyAccounts.customerProfileId, input.customerProfileId));
	const availablePoints = account
		? account.pointsBalance - account.pointsHeld
		: 0;

	return buildRedemptionPreview(rule, availablePoints, input);
}

/**
 * Redemption preview for the signed-in customer (checkout UI). A customer
 * without a profile yet has no points but still sees the rule's cap.
 */
export async function previewRedemptionForUser(
	db: Database,
	userId: string,
	input: { saleTotalMinor: number; points: number },
): Promise<RedemptionPreview> {
	assertPreviewInput(input);

	const rule = await getActiveRule(db);
	const [profile] = await db
		.select({ id: customerProfiles.id })
		.from(customerProfiles)
		.where(eq(customerProfiles.userId, userId));
	if (!profile) {
		return buildRedemptionPreview(rule, 0, input);
	}

	const [account] = await db
		.select()
		.from(loyaltyAccounts)
		.where(eq(loyaltyAccounts.customerProfileId, profile.id));
	const availablePoints = account
		? account.pointsBalance - account.pointsHeld
		: 0;

	return buildRedemptionPreview(rule, availablePoints, input);
}

/**
 * Reserve points for an online checkout's payment hold (L-004). Locks the
 * account, applies the same minimum/available/cap checks as `redeemForSale`
 * and increments `points_held`. Returns the redemption value in minor units.
 * Callers must already be in the checkout transaction.
 */
export async function holdPointsForSale(
	tx: Transaction,
	input: HoldPointsInput,
): Promise<number> {
	if (!Number.isInteger(input.points) || input.points <= 0) {
		throw new ServiceError("BAD_REQUEST", "Points must be a positive integer");
	}

	const rule = await getActiveRule(tx);
	if (!rule) {
		throw new ServiceError("BAD_REQUEST", "Loyalty rules are not configured");
	}

	const account = await getOrCreateAccount(tx, input.customerProfileId);
	if (input.points < rule.minRedeemPoints) {
		throw new ServiceError(
			"BAD_REQUEST",
			`At least ${rule.minRedeemPoints} points are required`,
		);
	}
	const availablePoints = account.pointsBalance - account.pointsHeld;
	if (input.points > availablePoints) {
		throw new ServiceError("CONFLICT", "Not enough points");
	}

	const valueMinor = input.points * rule.redeemValueMinorPerPoint;
	const maxValueMinor = Math.floor(
		(input.saleTotalMinor * rule.maxRedeemPercent) / 100,
	);
	if (valueMinor > maxValueMinor) {
		throw new ServiceError(
			"BAD_REQUEST",
			`At most ${rule.maxRedeemPercent}% of the sale total can be paid with points`,
		);
	}
	if (valueMinor >= input.saleTotalMinor) {
		throw new ServiceError(
			"BAD_REQUEST",
			"Redemption must leave an amount to pay",
		);
	}

	await tx
		.update(loyaltyAccounts)
		.set({
			pointsHeld: account.pointsHeld + input.points,
			updatedAt: new Date(),
		})
		.where(eq(loyaltyAccounts.id, account.id));

	return valueMinor;
}

/**
 * Commit a held online redemption on payment success: insert the LOYALTY
 * payment, debit the ledger and decrement both `points_held` and
 * `points_balance`. The sale row is already locked by the caller; the
 * payment/ledger idempotency keys make retries safe.
 */
export async function commitHeldPoints(
	tx: Transaction,
	input: CommitHeldPointsInput,
): Promise<typeof payments.$inferSelect> {
	const paymentKey = `${input.saleId}:loyalty`;
	const [existingPayment] = await tx
		.select()
		.from(payments)
		.where(eq(payments.idempotencyKey, paymentKey));
	if (existingPayment) {
		return existingPayment;
	}

	const account = await getOrCreateAccount(tx, input.customerProfileId);
	if (account.pointsHeld < input.points) {
		throw new ServiceError(
			"CONFLICT",
			"Held points are lower than the redemption",
		);
	}
	if (account.pointsBalance < input.points) {
		throw new ServiceError("CONFLICT", "Not enough points");
	}

	const now = new Date();
	const [payment] = await tx
		.insert(payments)
		.values({
			saleId: input.saleId,
			method: "LOYALTY",
			status: "SUCCEEDED",
			amountMinor: input.valueMinor,
			provider: "LOYALTY",
			idempotencyKey: paymentKey,
			receivedByUserId: input.actorUserId,
			paidAt: now,
		})
		.returning();
	if (!payment) {
		throw new ServiceError("CONFLICT", "Loyalty payment could not be recorded");
	}

	const balanceAfter = account.pointsBalance - input.points;
	await tx.insert(loyaltyTransactions).values({
		accountId: account.id,
		saleId: input.saleId,
		paymentId: payment.id,
		type: "REDEEM",
		pointsDelta: -input.points,
		balanceAfter,
		reason: `Redeemed online on sale ${input.saleReference}`,
		actorUserId: input.actorUserId,
		idempotencyKey: `REDEEM:${input.saleId}`,
	});
	await tx
		.update(loyaltyAccounts)
		.set({
			pointsBalance: balanceAfter,
			pointsHeld: account.pointsHeld - input.points,
			updatedAt: now,
		})
		.where(eq(loyaltyAccounts.id, account.id));

	return payment;
}

/**
 * Release a held online redemption on expiry or cancellation. Decrements
 * `points_held` only. Callers hold the sale row lock and only call this while
 * the sale is still PENDING_PAYMENT, so it runs at most once.
 */
export async function releaseHeldPoints(
	tx: Transaction,
	input: ReleaseHeldPointsInput,
): Promise<void> {
	if (input.points <= 0) {
		return;
	}

	const account = await getOrCreateAccount(tx, input.customerProfileId);
	if (account.pointsHeld < input.points) {
		throw new ServiceError(
			"CONFLICT",
			"Held points are lower than the reservation",
		);
	}

	await tx
		.update(loyaltyAccounts)
		.set({
			pointsHeld: account.pointsHeld - input.points,
			updatedAt: new Date(),
		})
		.where(eq(loyaltyAccounts.id, account.id));
}

/**
 * Redeem points as tender on a sale (L-004): insert a SUCCEEDED LOYALTY
 * payment, debit the append-only ledger and update the account projection.
 * The sale's `amount_paid_minor` projection is updated in the same
 * transaction so the database overpayment check stays satisfied.
 *
 * Callers must be inside the sale transaction. The sale row and account row
 * are locked, and the payment/ledger idempotency keys make retries safe.
 */
export async function redeemForSale(
	tx: Transaction,
	input: RedeemForSaleInput,
): Promise<number> {
	if (!Number.isInteger(input.points) || input.points <= 0) {
		throw new ServiceError("BAD_REQUEST", "Points must be a positive integer");
	}

	const rule = await getActiveRule(tx);
	if (!rule) {
		throw new ServiceError("BAD_REQUEST", "Loyalty rules are not configured");
	}

	const [sale] = await tx
		.select()
		.from(sales)
		.where(eq(sales.id, input.saleId))
		.for("update");
	if (!sale) {
		throw new ServiceError("NOT_FOUND", "Sale not found");
	}
	if (sale.customerProfileId !== input.customerProfileId) {
		throw new ServiceError(
			"BAD_REQUEST",
			"Sale does not belong to this customer",
		);
	}

	const paymentKey = `${sale.id}:loyalty`;
	const [existingPayment] = await tx
		.select()
		.from(payments)
		.where(eq(payments.idempotencyKey, paymentKey));
	if (existingPayment) {
		return existingPayment.amountMinor;
	}

	const account = await getOrCreateAccount(tx, input.customerProfileId);
	if (input.points < rule.minRedeemPoints) {
		throw new ServiceError(
			"BAD_REQUEST",
			`At least ${rule.minRedeemPoints} points are required`,
		);
	}
	if (input.points > account.pointsBalance - account.pointsHeld) {
		throw new ServiceError("CONFLICT", "Not enough points");
	}

	const valueMinor = input.points * rule.redeemValueMinorPerPoint;
	const maxValueMinor = Math.floor(
		(sale.totalMinor * rule.maxRedeemPercent) / 100,
	);
	if (valueMinor > maxValueMinor) {
		throw new ServiceError(
			"BAD_REQUEST",
			`At most ${rule.maxRedeemPercent}% of the sale total can be paid with points`,
		);
	}

	const remainingDue = sale.totalMinor - sale.amountPaidMinor;
	if (valueMinor > remainingDue) {
		throw new ServiceError(
			"BAD_REQUEST",
			"Redemption exceeds the outstanding balance",
		);
	}

	const now = new Date();
	const [payment] = await tx
		.insert(payments)
		.values({
			saleId: sale.id,
			method: "LOYALTY",
			status: "SUCCEEDED",
			amountMinor: valueMinor,
			provider: "LOYALTY",
			idempotencyKey: paymentKey,
			receivedByUserId: input.actorUserId,
			paidAt: now,
		})
		.returning();
	if (!payment) {
		throw new ServiceError("CONFLICT", "Loyalty payment could not be recorded");
	}

	const balanceAfter = account.pointsBalance - input.points;
	await tx.insert(loyaltyTransactions).values({
		accountId: account.id,
		saleId: sale.id,
		paymentId: payment.id,
		type: "REDEEM",
		pointsDelta: -input.points,
		balanceAfter,
		reason: `Redeemed on sale ${sale.reference}`,
		actorUserId: input.actorUserId,
		idempotencyKey: `REDEEM:${sale.id}`,
	});
	await tx
		.update(loyaltyAccounts)
		.set({ pointsBalance: balanceAfter, updatedAt: now })
		.where(eq(loyaltyAccounts.id, account.id));
	await tx
		.update(sales)
		.set({ amountPaidMinor: sale.amountPaidMinor + valueMinor })
		.where(eq(sales.id, sale.id));

	return valueMinor;
}

/**
 * Award points once for a fully settled sale (L-001). Only PAID/COMPLETED
 * sales with a customer earn, and only on the amount settled by non-loyalty
 * tender. The `EARN:<saleId>` ledger key makes repeated calls harmless.
 */
export async function earnForSale(
	tx: Transaction,
	saleId: string,
): Promise<number> {
	const [sale] = await tx
		.select()
		.from(sales)
		.where(eq(sales.id, saleId))
		.for("update");
	if (!sale) {
		throw new ServiceError("NOT_FOUND", "Sale not found");
	}
	if (
		(sale.status !== "PAID" && sale.status !== "COMPLETED") ||
		!sale.customerProfileId
	) {
		return 0;
	}

	const rule = await getActiveRule(tx);
	if (!rule) {
		return 0;
	}

	const loyaltyPayments = await tx
		.select({ amountMinor: payments.amountMinor })
		.from(payments)
		.where(
			and(
				eq(payments.saleId, saleId),
				eq(payments.status, "SUCCEEDED"),
				eq(payments.method, "LOYALTY"),
			),
		);
	const loyaltyMinor = loyaltyPayments.reduce(
		(sum, payment) => sum + payment.amountMinor,
		0,
	);
	// A credited priority fitting fee is tender, not a purchase: it never earns.
	const eligibleMinor =
		sale.totalMinor - loyaltyMinor - sale.priorityCreditMinor;
	const points =
		Math.floor(eligibleMinor / EARN_UNIT_MINOR) * rule.earnRatePointsPerHundred;
	if (points <= 0) {
		return 0;
	}

	const account = await getOrCreateAccount(tx, sale.customerProfileId);
	const balanceAfter = account.pointsBalance + points;
	const [entry] = await tx
		.insert(loyaltyTransactions)
		.values({
			accountId: account.id,
			saleId,
			type: "EARN",
			pointsDelta: points,
			balanceAfter,
			reason: `Earned on sale ${sale.reference}`,
			idempotencyKey: `EARN:${saleId}`,
		})
		.onConflictDoNothing({
			target: loyaltyTransactions.idempotencyKey,
		})
		.returning();

	if (!entry) {
		return 0;
	}

	await tx
		.update(loyaltyAccounts)
		.set({ pointsBalance: balanceAfter, updatedAt: new Date() })
		.where(eq(loyaltyAccounts.id, account.id));
	return points;
}

/**
 * Manual adjustment by OWNER/MANAGER. A non-zero delta and a reason are
 * mandatory, and the resulting balance may never go negative.
 */
export async function adjustPoints(
	db: Database,
	input: AdjustPointsInput,
): Promise<{ account: LoyaltyAccount; transaction: LoyaltyTransaction }> {
	if (!Number.isInteger(input.pointsDelta) || input.pointsDelta === 0) {
		throw new ServiceError(
			"BAD_REQUEST",
			"Points adjustment must be a non-zero integer",
		);
	}
	const reason = input.reason?.trim();
	if (!reason) {
		throw new ServiceError(
			"BAD_REQUEST",
			"A reason is required for a points adjustment",
		);
	}

	return await db.transaction(async (tx) => {
		const account = await getOrCreateAccount(tx, input.customerProfileId);
		const balanceAfter = account.pointsBalance + input.pointsDelta;
		if (balanceAfter < 0) {
			throw new ServiceError(
				"CONFLICT",
				"Adjustment would make the points balance negative",
			);
		}
		if (balanceAfter < account.pointsHeld) {
			throw new ServiceError(
				"CONFLICT",
				"Adjustment would spend points held by a pending online checkout",
			);
		}

		const [entry] = await tx
			.insert(loyaltyTransactions)
			.values({
				accountId: account.id,
				type: "ADJUST",
				pointsDelta: input.pointsDelta,
				balanceAfter,
				reason,
				actorUserId: input.actorUserId,
				idempotencyKey: `ADJUST:${randomUUID()}`,
			})
			.returning();
		if (!entry) {
			throw new ServiceError("CONFLICT", "Adjustment could not be recorded");
		}

		const [updated] = await tx
			.update(loyaltyAccounts)
			.set({ pointsBalance: balanceAfter, updatedAt: new Date() })
			.where(eq(loyaltyAccounts.id, account.id))
			.returning();
		if (!updated) {
			throw new ServiceError(
				"CONFLICT",
				"Loyalty account could not be updated",
			);
		}

		return { account: updated, transaction: entry };
	});
}

/**
 * Compensate a sale's EARN entry with a REVERSE row (never a delete). The
 * `REVERSE:<saleId>` key makes repeats harmless. If the customer already spent
 * the points, the reversal is refused rather than driving the balance below
 * zero; a manager can adjust the account first.
 */
export async function reverseSaleAward(
	db: Database,
	input: ReverseSaleAwardInput,
) {
	const reason = input.reason?.trim();
	if (!reason) {
		throw new ServiceError(
			"BAD_REQUEST",
			"A reason is required for a reversal",
		);
	}

	return await db.transaction(async (tx) => {
		const [earned] = await tx
			.select()
			.from(loyaltyTransactions)
			.where(
				and(
					eq(loyaltyTransactions.saleId, input.saleId),
					eq(loyaltyTransactions.type, "EARN"),
				),
			);
		if (!earned) {
			return { reversed: false, alreadyReversed: false, transaction: null };
		}

		const [existing] = await tx
			.select()
			.from(loyaltyTransactions)
			.where(eq(loyaltyTransactions.idempotencyKey, `REVERSE:${input.saleId}`));
		if (existing) {
			return {
				reversed: false,
				alreadyReversed: true,
				transaction: existing,
			};
		}

		const [account] = await tx
			.select()
			.from(loyaltyAccounts)
			.where(eq(loyaltyAccounts.id, earned.accountId))
			.for("update");
		if (!account) {
			throw new ServiceError("NOT_FOUND", "Loyalty account not found");
		}
		if (account.pointsBalance - account.pointsHeld < earned.pointsDelta) {
			throw new ServiceError(
				"CONFLICT",
				"Points have already been spent or are held; the award cannot be reversed",
			);
		}

		const balanceAfter = account.pointsBalance - earned.pointsDelta;
		const [entry] = await tx
			.insert(loyaltyTransactions)
			.values({
				accountId: account.id,
				saleId: input.saleId,
				type: "REVERSE",
				pointsDelta: -earned.pointsDelta,
				balanceAfter,
				reason,
				actorUserId: input.actorUserId,
				idempotencyKey: `REVERSE:${input.saleId}`,
			})
			.returning();
		if (!entry) {
			return { reversed: false, alreadyReversed: true, transaction: null };
		}

		await tx
			.update(loyaltyAccounts)
			.set({ pointsBalance: balanceAfter, updatedAt: new Date() })
			.where(eq(loyaltyAccounts.id, account.id));

		return { reversed: true, alreadyReversed: false, transaction: entry };
	});
}

/**
 * Staff POS lookup by phone. Returns only what is needed to attach the
 * customer to a sale: profile identity and loyalty balance.
 */
export async function lookupCustomersByPhone(db: Database, phone: string) {
	const trimmed = phone.trim();
	if (!trimmed) {
		return [];
	}

	return await db
		.select({
			customerProfileId: customerProfiles.id,
			fullName: customerProfiles.fullName,
			phone: customerProfiles.phone,
			pointsBalance: sql<number>`coalesce(${loyaltyAccounts.pointsBalance}, 0)`,
		})
		.from(customerProfiles)
		.leftJoin(
			loyaltyAccounts,
			eq(loyaltyAccounts.customerProfileId, customerProfiles.id),
		)
		.where(eq(customerProfiles.phone, trimmed))
		.limit(20);
}
