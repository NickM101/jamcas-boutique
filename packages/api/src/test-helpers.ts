import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import type { Session } from "@jamcas-boutique/auth";
import { createDb, type Database } from "@jamcas-boutique/db";
import { user } from "@jamcas-boutique/db/schema/auth";
import {
	branches,
	branchSettings,
	userRoles,
} from "@jamcas-boutique/db/schema/branches";
import { sql } from "drizzle-orm";

import type { StaffRole } from "./authz";
import { appRouter } from "./routers/index";

/**
 * Resolve the test database URL.
 *
 * CI can inject DATABASE_URL. Locally the worktree keeps it in packages/db/.env
 * (or packages/api/.env), so fall back to reading those files instead of
 * requiring varlock in the API package.
 */
export function resolveDatabaseUrl(): string {
	// Tests must never truncate the development database: prefer an explicit
	// test database from the environment or the local env files.
	if (process.env.TEST_DATABASE_URL) {
		return process.env.TEST_DATABASE_URL;
	}
	if (process.env.DATABASE_URL) {
		return process.env.DATABASE_URL;
	}

	const candidates = [
		join(import.meta.dir, "../.env"),
		join(import.meta.dir, "../../db/.env"),
	];
	for (const file of candidates) {
		try {
			const contents = readFileSync(file, "utf8");
			const test = contents.match(/^TEST_DATABASE_URL=(.+)$/m);
			if (test?.[1]) {
				return test[1].trim();
			}
			const development = contents.match(/^DATABASE_URL=(.+)$/m);
			if (development?.[1]) {
				return development[1].trim();
			}
		} catch {
			// Try the next candidate.
		}
	}

	throw new Error(
		"DATABASE_URL is not set and no local .env file was found for the API tests",
	);
}

export function createTestDb(): Database {
	return createDb({ DATABASE_URL: resolveDatabaseUrl() });
}

/** Clean slate between tests; same isolated database as packages/db tests. */
export async function resetDatabase(db: Database) {
	await db.execute(sql`
		TRUNCATE TABLE
			"notifications",
			"audit_logs",
			"return_item_units",
			"sale_item_units",
			"reservation_allocation_units",
			"stock_transfer_item_units",
			"garment_units",
			"refunds",
			"return_status_history",
			"return_items",
			"returns",
			"loyalty_transactions",
			"loyalty_accounts",
			"loyalty_rules",
			"payment_events",
			"payments",
			"sale_status_history",
			"sale_items",
			"sales",
			"reservation_payments",
			"reservation_status_history",
			"reservation_allocations",
			"reservation_items",
			"reservations",
			"appointments",
			"product_recommendations",
			"recommendation_runs",
			"customer_events",
			"customer_measurement_profiles",
			"customer_profiles",
			"newsletter_subscribers",
			"branch_settings",
			"stock_transfer_items",
			"stock_transfers",
			"stock_movements",
			"inventory",
			"product_occasions",
			"product_images",
			"product_variants",
			"products",
			"occasions",
			"categories",
			"user_roles",
			"branches",
			"user",
			"session",
			"account",
			"verification"
		RESTART IDENTITY CASCADE
	`);
}

/**
 * Minimal Better Auth session for service/router tests. Tests only need the
 * user id; authz never trusts anything else from the session.
 */
export function testSession(userId: string): Session {
	return {
		user: {
			id: userId,
			name: `Test ${userId.slice(-6)}`,
			email: `${userId}@example.com`,
			emailVerified: false,
			image: null,
			createdAt: new Date(),
			updatedAt: new Date(),
		},
		session: {
			id: `session-${userId}`,
			token: `token-${userId}`,
			userId,
			expiresAt: new Date(Date.now() + 60 * 60 * 1000),
			createdAt: new Date(),
			updatedAt: new Date(),
			ipAddress: null,
			userAgent: "bun-test",
		},
	} as unknown as Session;
}

/** Unwrap a single-row result without non-null assertions. */
export function one<T>(rows: readonly T[]): T {
	const [row] = rows;
	if (!row) {
		throw new Error("Expected one row");
	}
	return row;
}

export async function createBranch(db: Database, name: string) {
	return one(await db.insert(branches).values({ name }).returning());
}

/** Branch operating configuration with the documented defaults (R-001). */
export async function createBranchSettings(
	db: Database,
	branchId: string,
	overrides: Partial<typeof branchSettings.$inferInsert> = {},
) {
	return one(
		await db
			.insert(branchSettings)
			.values({
				branchId,
				timezone: "Africa/Nairobi",
				openingTime: "09:00",
				closingTime: "18:00",
				closedWeekdays: [0],
				appointmentSlotMinutes: 45,
				fittingCapacity: 2,
				holdGraceMinutes: 30,
				pendingExpiryHours: 24,
				requiresReservationConfirmation: false,
				maxDiscountPercent: 10,
				onlineSaleHoldMinutes: 30,
				...overrides,
			})
			.returning(),
	);
}

/** Better Auth user for customer flows (profile rows are created by services). */
export async function createCustomer(
	db: Database,
	input: { fullName?: string; userId?: string } = {},
) {
	const userId = input.userId ?? `customer-${randomUUID()}`;
	await db.insert(user).values({
		id: userId,
		name: input.fullName ?? `Customer ${userId.slice(-6)}`,
		email: `${userId}@example.com`,
	});
	return { userId, session: testSession(userId) };
}

/** Insert a Better Auth user plus a user_roles assignment. */
export async function createStaff(
	db: Database,
	input: { role: StaffRole; branchId: string | null; userId?: string },
) {
	const userId = input.userId ?? `staff-${randomUUID()}`;
	await db.insert(user).values({
		id: userId,
		name: `Staff ${userId.slice(-6)}`,
		email: `${userId}@example.com`,
	});
	await db.insert(userRoles).values({
		userId,
		role: input.role,
		branchId: input.branchId,
	});

	return { userId, session: testSession(userId) };
}

/** tRPC caller for in-process router tests. */
export function createCaller(db: Database, session: Session | null = null) {
	return appRouter.createCaller({ db, session });
}
