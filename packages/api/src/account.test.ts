import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";

import {
	customerMeasurementProfiles,
	customerProfiles,
} from "@jamcas-boutique/db/schema/customers";
import { loyaltyAccounts } from "@jamcas-boutique/db/schema/loyalty";
import { notifications } from "@jamcas-boutique/db/schema/notifications";
import {
	appointments,
	reservations,
} from "@jamcas-boutique/db/schema/reservations";
import { sales } from "@jamcas-boutique/db/schema/sales";
import { eq } from "drizzle-orm";

import {
	createBranch,
	createCaller,
	createCustomer,
	createStaff,
	createTestDb,
	one,
	resetDatabase,
} from "./test-helpers";

const db = createTestDb();

afterAll(async () => {
	await resetDatabase(db);
	await db.$client.close();
});

beforeEach(async () => {
	await resetDatabase(db);
});

describe("account.me", () => {
	test("requires an authenticated session", async () => {
		const caller = createCaller(db);
		await expect(caller.account.me()).rejects.toMatchObject({
			code: "UNAUTHORIZED",
		});
	});

	test("returns branch roles and the customer profile", async () => {
		const branch = await createBranch(db, "Chuka Main");
		const { userId, session } = await createStaff(db, {
			role: "INVENTORY",
			branchId: branch.id,
		});
		await db.insert(customerProfiles).values({
			userId,
			fullName: "Amina Wanjiku",
			phone: "+254700000003",
		});

		const caller = createCaller(db, session);
		const result = await caller.account.me();

		expect(result.user.id).toBe(userId);
		expect(result.roles).toEqual([
			{ role: "INVENTORY", branchId: branch.id, branchName: "Chuka Main" },
		]);
		expect(result.customerProfile?.fullName).toBe("Amina Wanjiku");
		expect(result.customerProfile?.phone).toBe("+254700000003");
	});

	test("owner assignments span branches and have no branch name", async () => {
		const { session } = await createStaff(db, {
			role: "OWNER",
			branchId: null,
		});

		const caller = createCaller(db, session);
		const result = await caller.account.me();

		expect(result.roles).toEqual([
			{ role: "OWNER", branchId: null, branchName: null },
		]);
		expect(result.customerProfile).toBeNull();
		expect(result.summary).toEqual({
			loyaltyPointsBalance: 0,
			loyaltyPointsHeld: 0,
			unreadNotificationCount: 0,
			latestMeasurementAt: null,
			upcomingReservation: null,
			orderCount: 0,
		});
	});

	test("summarises loyalty, notifications, measurements, orders and the next fitting", async () => {
		const branch = await createBranch(db, "Chuka Main");
		const { userId, session } = await createCustomer(db);
		const profile = one(
			await db
				.insert(customerProfiles)
				.values({ userId, phone: "+254700000009" })
				.returning(),
		);

		await db.insert(loyaltyAccounts).values({
			customerProfileId: profile.id,
			pointsBalance: 250,
			pointsHeld: 50,
		});
		const latestMeasurementAt = new Date("2026-12-01T09:00:00Z");
		await db.insert(customerMeasurementProfiles).values({
			customerProfileId: profile.id,
			bustCm: 90,
			recordedAt: latestMeasurementAt,
		});
		await db.insert(notifications).values([
			{
				recipientUserId: userId,
				type: "APPOINTMENT_REMINDER",
				title: "Reminder",
				body: "Your fitting is soon.",
				dedupeKey: `UNREAD:${randomUUID()}`,
			},
			{
				recipientUserId: userId,
				type: "APPOINTMENT_REMINDER",
				title: "Read",
				body: "Already read.",
				dedupeKey: `READ:${randomUUID()}`,
				readAt: new Date(),
			},
		]);
		await db.insert(sales).values({
			reference: `SALE-${randomUUID().slice(0, 8)}`,
			idempotencyKey: `idem-${randomUUID()}`,
			channel: "ONLINE",
			branchId: branch.id,
			customerProfileId: profile.id,
			status: "COMPLETED",
			subtotalMinor: 500_000,
			totalMinor: 500_000,
			amountPaidMinor: 500_000,
		});

		const startAt = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000);
		const appointment = one(
			await db
				.insert(appointments)
				.values({
					branchId: branch.id,
					customerProfileId: profile.id,
					startAt,
					endAt: new Date(startAt.getTime() + 45 * 60 * 1000),
				})
				.returning(),
		);
		await db.insert(reservations).values({
			reference: `RSV-${randomUUID().slice(0, 8)}`,
			appointmentId: appointment.id,
			customerProfileId: profile.id,
			status: "CONFIRMED",
		});

		const caller = createCaller(db, session);
		const result = await caller.account.me();

		expect(result.summary.loyaltyPointsBalance).toBe(250);
		expect(result.summary.loyaltyPointsHeld).toBe(50);
		expect(result.summary.unreadNotificationCount).toBe(1);
		expect(result.summary.latestMeasurementAt).toEqual(latestMeasurementAt);
		expect(result.summary.orderCount).toBe(1);
		expect(result.summary.upcomingReservation?.startAt).toEqual(startAt);
		expect(result.summary.upcomingReservation?.status).toBe("CONFIRMED");
	});
});

describe("account.updateProfile", () => {
	test("requires an authenticated session", async () => {
		const caller = createCaller(db);
		await expect(
			caller.account.updateProfile({ phone: "+254700000000" }),
		).rejects.toMatchObject({ code: "UNAUTHORIZED" });
	});

	test("creates the profile on first update and normalises the phone", async () => {
		const { userId, session } = await createCustomer(db);
		const caller = createCaller(db, session);

		const updated = await caller.account.updateProfile({
			fullName: "Amina Njeri",
			phone: "0712 345 678",
			notes: "Prefers emerald",
		});

		expect(updated.fullName).toBe("Amina Njeri");
		expect(updated.phone).toBe("0712345678");
		expect(updated.notes).toBe("Prefers emerald");
		expect(updated.engagementOptOut).toBe(false);

		const [stored] = await db
			.select()
			.from(customerProfiles)
			.where(eq(customerProfiles.userId, userId));
		expect(stored?.id).toBe(updated.id);
	});

	test("updates only the supplied fields and clears with null", async () => {
		const { userId, session } = await createCustomer(db);
		await db.insert(customerProfiles).values({
			userId,
			fullName: "Amina Njeri",
			phone: "+254700000001",
			notes: "Old note",
		});
		const caller = createCaller(db, session);

		const updated = await caller.account.updateProfile({
			phone: null,
			notes: "  New note  ",
		});

		expect(updated.fullName).toBe("Amina Njeri");
		expect(updated.phone).toBeNull();
		expect(updated.notes).toBe("New note");
	});

	test("rejects an invalid phone number", async () => {
		const { session } = await createCustomer(db);
		const caller = createCaller(db, session);

		await expect(
			caller.account.updateProfile({ phone: "123" }),
		).rejects.toMatchObject({ code: "BAD_REQUEST" });
	});

	test("does not touch another customer's profile", async () => {
		const owner = await createCustomer(db);
		const other = await createCustomer(db);
		const mine = one(
			await db
				.insert(customerProfiles)
				.values({ userId: owner.userId, phone: "+254700000001" })
				.returning(),
		);
		const theirs = one(
			await db
				.insert(customerProfiles)
				.values({ userId: other.userId, phone: "+254700000002" })
				.returning(),
		);

		const caller = createCaller(db, owner.session);
		await caller.account.updateProfile({ phone: "+254799999999" });

		const rows = await db.select().from(customerProfiles);
		const byId = new Map(rows.map((row) => [row.id, row.phone]));
		expect(byId.get(mine.id)).toBe("+254799999999");
		expect(byId.get(theirs.id)).toBe("+254700000002");
	});
});
