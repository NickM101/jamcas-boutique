import type { Database } from "@jamcas-boutique/db";
import { user } from "@jamcas-boutique/db/schema/auth";
import { branches } from "@jamcas-boutique/db/schema/branches";
import { customerProfiles } from "@jamcas-boutique/db/schema/customers";
import {
	appointments,
	reservations,
} from "@jamcas-boutique/db/schema/reservations";
import { saleItems, sales } from "@jamcas-boutique/db/schema/sales";
import {
	type AnyColumn,
	and,
	count,
	desc,
	eq,
	gt,
	gte,
	inArray,
	lte,
	type SQL,
	sql,
} from "drizzle-orm";

const SETTLED_STATUSES = ["PAID", "COMPLETED"] as const;

export type ReportRangeInput = {
	from: Date;
	to: Date;
	branchIds?: string[];
};

function branchScopeCondition(
	column: AnyColumn,
	branchIds: string[] | undefined,
): SQL | undefined {
	if (!branchIds) {
		return undefined;
	}
	if (branchIds.length === 0) {
		return sql`false`;
	}
	return inArray(column, branchIds);
}

function settledConditions(input: ReportRangeInput): SQL {
	const conditions: SQL[] = [
		inArray(sales.status, [...SETTLED_STATUSES]),
		gte(sales.createdAt, input.from),
		lte(sales.createdAt, input.to),
	];
	const branchScope = branchScopeCondition(sales.branchId, input.branchIds);
	if (branchScope) {
		conditions.push(branchScope);
	}
	return and(...conditions) as SQL;
}

function toNumber(value: string | number | null | undefined) {
	return Number(value ?? 0);
}

/**
 * OWNER/MANAGER sales aggregate over a date range (A-008): gross, discounts,
 * paid and outstanding totals plus branch, channel and daily breakdowns.
 */
export async function salesSummary(db: Database, input: ReportRangeInput) {
	const where = settledConditions(input);

	const [totals, byBranch, byChannel, byDay] = await Promise.all([
		db
			.select({
				saleCount: count(),
				grossMinor: sql<string>`coalesce(sum(${sales.subtotalMinor}), 0)`,
				discountsMinor: sql<string>`coalesce(sum(${sales.discountMinor}), 0)`,
				paidMinor: sql<string>`coalesce(sum(${sales.amountPaidMinor}), 0)`,
				outstandingMinor: sql<string>`coalesce(sum(${sales.balanceDueMinor}), 0)`,
			})
			.from(sales)
			.where(where),
		db
			.select({
				branchId: sales.branchId,
				branchName: branches.name,
				saleCount: count(),
				grossMinor: sql<string>`coalesce(sum(${sales.subtotalMinor}), 0)`,
				discountsMinor: sql<string>`coalesce(sum(${sales.discountMinor}), 0)`,
				paidMinor: sql<string>`coalesce(sum(${sales.amountPaidMinor}), 0)`,
				outstandingMinor: sql<string>`coalesce(sum(${sales.balanceDueMinor}), 0)`,
			})
			.from(sales)
			.innerJoin(branches, eq(branches.id, sales.branchId))
			.where(where)
			.groupBy(sales.branchId, branches.name)
			.orderBy(branches.name),
		db
			.select({
				channel: sales.channel,
				saleCount: count(),
				grossMinor: sql<string>`coalesce(sum(${sales.subtotalMinor}), 0)`,
				paidMinor: sql<string>`coalesce(sum(${sales.amountPaidMinor}), 0)`,
			})
			.from(sales)
			.where(where)
			.groupBy(sales.channel)
			.orderBy(sales.channel),
		db
			.select({
				day: sql<string>`to_char(date_trunc('day', ${sales.createdAt}), 'YYYY-MM-DD')`,
				saleCount: count(),
				grossMinor: sql<string>`coalesce(sum(${sales.subtotalMinor}), 0)`,
				paidMinor: sql<string>`coalesce(sum(${sales.amountPaidMinor}), 0)`,
			})
			.from(sales)
			.where(where)
			.groupBy(sql`date_trunc('day', ${sales.createdAt})`)
			.orderBy(sql`date_trunc('day', ${sales.createdAt})`),
	]);

	const totalRow = totals[0];
	return {
		totals: {
			saleCount: totalRow?.saleCount ?? 0,
			grossMinor: toNumber(totalRow?.grossMinor),
			discountsMinor: toNumber(totalRow?.discountsMinor),
			paidMinor: toNumber(totalRow?.paidMinor),
			outstandingMinor: toNumber(totalRow?.outstandingMinor),
		},
		byBranch: byBranch.map((row) => ({
			...row,
			grossMinor: toNumber(row.grossMinor),
			discountsMinor: toNumber(row.discountsMinor),
			paidMinor: toNumber(row.paidMinor),
			outstandingMinor: toNumber(row.outstandingMinor),
		})),
		byChannel: byChannel.map((row) => ({
			...row,
			grossMinor: toNumber(row.grossMinor),
			paidMinor: toNumber(row.paidMinor),
		})),
		byDay: byDay.map((row) => ({
			...row,
			grossMinor: toNumber(row.grossMinor),
			paidMinor: toNumber(row.paidMinor),
		})),
	};
}

export type TopProductsInput = ReportRangeInput & { limit: number };

/** Best-selling variants by revenue over the range. */
export async function topProducts(db: Database, input: TopProductsInput) {
	const rows = await db
		.select({
			variantId: saleItems.variantId,
			sku: saleItems.skuSnapshot,
			productName: saleItems.productNameSnapshot,
			quantitySold: sql<string>`sum(${saleItems.quantity})`,
			revenueMinor: sql<string>`sum(${saleItems.lineTotalMinor})`,
		})
		.from(saleItems)
		.innerJoin(sales, eq(sales.id, saleItems.saleId))
		.where(settledConditions(input))
		.groupBy(
			saleItems.variantId,
			saleItems.skuSnapshot,
			saleItems.productNameSnapshot,
		)
		.orderBy(desc(sql`sum(${saleItems.lineTotalMinor})`))
		.limit(input.limit);

	return rows.map((row) => ({
		...row,
		quantitySold: toNumber(row.quantitySold),
		revenueMinor: toNumber(row.revenueMinor),
	}));
}

/** Sales that still owe money, oldest first. */
export async function outstandingSales(
	db: Database,
	input: { branchIds?: string[] },
) {
	const conditions: SQL[] = [
		inArray(sales.status, ["PENDING_PAYMENT", "PAID"]),
		gt(sales.balanceDueMinor, 0),
	];
	const branchScope = branchScopeCondition(sales.branchId, input.branchIds);
	if (branchScope) {
		conditions.push(branchScope);
	}

	return await db
		.select({
			id: sales.id,
			reference: sales.reference,
			status: sales.status,
			channel: sales.channel,
			branchId: sales.branchId,
			branchName: branches.name,
			customerProfileId: sales.customerProfileId,
			customerName: customerProfiles.fullName,
			customerAccountName: user.name,
			totalMinor: sales.totalMinor,
			amountPaidMinor: sales.amountPaidMinor,
			balanceDueMinor: sales.balanceDueMinor,
			createdAt: sales.createdAt,
			expiresAt: sales.expiresAt,
		})
		.from(sales)
		.innerJoin(branches, eq(branches.id, sales.branchId))
		.leftJoin(
			customerProfiles,
			eq(customerProfiles.id, sales.customerProfileId),
		)
		.leftJoin(user, eq(user.id, customerProfiles.userId))
		.where(and(...conditions))
		.orderBy(sales.createdAt)
		.limit(200);
}

/** Reservation counts by status for reservations created in the range. */
export async function reservationsByStatus(
	db: Database,
	input: ReportRangeInput,
) {
	const conditions: SQL[] = [
		gte(reservations.createdAt, input.from),
		lte(reservations.createdAt, input.to),
	];
	const branchScope = branchScopeCondition(
		appointments.branchId,
		input.branchIds,
	);
	if (branchScope) {
		conditions.push(branchScope);
	}

	return await db
		.select({ status: reservations.status, total: count() })
		.from(reservations)
		.innerJoin(appointments, eq(appointments.id, reservations.appointmentId))
		.where(and(...conditions))
		.groupBy(reservations.status)
		.orderBy(reservations.status);
}
