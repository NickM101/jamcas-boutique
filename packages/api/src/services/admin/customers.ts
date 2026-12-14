import type { Database } from "@jamcas-boutique/db";
import { user } from "@jamcas-boutique/db/schema/auth";
import { customerProfiles } from "@jamcas-boutique/db/schema/customers";
import { reservations } from "@jamcas-boutique/db/schema/reservations";
import { sales } from "@jamcas-boutique/db/schema/sales";
import {
	and,
	count,
	desc,
	eq,
	ilike,
	inArray,
	or,
	type SQL,
} from "drizzle-orm";

import { ServiceError } from "../errors";
import { likePattern } from "./shared";

export type ListCustomersInput = {
	search?: string;
	limit: number;
	offset: number;
};

async function countsByProfile(db: Database, profileIds: string[]) {
	if (profileIds.length === 0) {
		return {
			reservationCounts: new Map<string, number>(),
			saleCounts: new Map<string, number>(),
		};
	}

	const [reservationRows, saleRows] = await Promise.all([
		db
			.select({
				customerProfileId: reservations.customerProfileId,
				value: count(),
			})
			.from(reservations)
			.where(inArray(reservations.customerProfileId, profileIds))
			.groupBy(reservations.customerProfileId),
		db
			.select({ customerProfileId: sales.customerProfileId, value: count() })
			.from(sales)
			.where(inArray(sales.customerProfileId, profileIds))
			.groupBy(sales.customerProfileId),
	]);

	return {
		reservationCounts: new Map(
			reservationRows.map((row) => [row.customerProfileId, row.value]),
		),
		saleCounts: new Map(
			saleRows
				.filter((row) => row.customerProfileId !== null)
				.map((row) => [row.customerProfileId as string, row.value]),
		),
	};
}

/** OWNER/MANAGER customer directory (A-007): contact and activity counts. */
export async function listCustomers(db: Database, input: ListCustomersInput) {
	const conditions: SQL[] = [];
	if (input.search) {
		const pattern = likePattern(input.search);
		conditions.push(
			or(
				ilike(customerProfiles.fullName, pattern),
				ilike(customerProfiles.phone, pattern),
				ilike(user.email, pattern),
				ilike(user.name, pattern),
			) as SQL,
		);
	}
	const where = conditions.length ? and(...conditions) : undefined;

	const [rows, total] = await Promise.all([
		db
			.select({
				id: customerProfiles.id,
				userId: customerProfiles.userId,
				fullName: customerProfiles.fullName,
				phone: customerProfiles.phone,
				engagementOptOut: customerProfiles.engagementOptOut,
				createdAt: customerProfiles.createdAt,
				userName: user.name,
				userEmail: user.email,
			})
			.from(customerProfiles)
			.innerJoin(user, eq(user.id, customerProfiles.userId))
			.where(where)
			.orderBy(customerProfiles.createdAt)
			.limit(input.limit)
			.offset(input.offset),
		db
			.select({ value: count() })
			.from(customerProfiles)
			.innerJoin(user, eq(user.id, customerProfiles.userId))
			.where(where),
	]);

	const { reservationCounts, saleCounts } = await countsByProfile(
		db,
		rows.map((row) => row.id),
	);

	return {
		items: rows.map((row) => ({
			id: row.id,
			userId: row.userId,
			fullName: row.fullName,
			displayName: row.userName,
			phone: row.phone,
			email: row.userEmail,
			engagementOptOut: row.engagementOptOut,
			createdAt: row.createdAt,
			reservationCount: reservationCounts.get(row.id) ?? 0,
			saleCount: saleCounts.get(row.id) ?? 0,
		})),
		total: total[0]?.value ?? 0,
	};
}

/** Customer detail with recent reservation and sale references. */
export async function getCustomer(db: Database, customerProfileId: string) {
	const [row] = await db
		.select({
			profile: customerProfiles,
			userName: user.name,
			userEmail: user.email,
		})
		.from(customerProfiles)
		.innerJoin(user, eq(user.id, customerProfiles.userId))
		.where(eq(customerProfiles.id, customerProfileId));
	if (!row) {
		throw new ServiceError("NOT_FOUND", "Customer not found");
	}

	const [reservationCount, saleCount, recentReservations, recentSales] =
		await Promise.all([
			db
				.select({ value: count() })
				.from(reservations)
				.where(eq(reservations.customerProfileId, customerProfileId)),
			db
				.select({ value: count() })
				.from(sales)
				.where(eq(sales.customerProfileId, customerProfileId)),
			db
				.select({
					id: reservations.id,
					reference: reservations.reference,
					status: reservations.status,
					expiresAt: reservations.expiresAt,
					createdAt: reservations.createdAt,
				})
				.from(reservations)
				.where(eq(reservations.customerProfileId, customerProfileId))
				.orderBy(desc(reservations.createdAt))
				.limit(5),
			db
				.select({
					id: sales.id,
					reference: sales.reference,
					status: sales.status,
					channel: sales.channel,
					totalMinor: sales.totalMinor,
					amountPaidMinor: sales.amountPaidMinor,
					balanceDueMinor: sales.balanceDueMinor,
					createdAt: sales.createdAt,
				})
				.from(sales)
				.where(eq(sales.customerProfileId, customerProfileId))
				.orderBy(desc(sales.createdAt))
				.limit(5),
		]);

	return {
		...row.profile,
		displayName: row.userName,
		email: row.userEmail,
		reservationCount: reservationCount[0]?.value ?? 0,
		saleCount: saleCount[0]?.value ?? 0,
		recentReservations,
		recentSales,
	};
}
