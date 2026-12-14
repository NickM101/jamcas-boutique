import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { customerProfiles } from "@jamcas-boutique/db/schema/customers";
import { notifications } from "@jamcas-boutique/db/schema/notifications";
import { appointments } from "@jamcas-boutique/db/schema/reservations";
import { count, eq } from "drizzle-orm";

import { runJobs } from "./scripts/jobs";
import {
	getNotificationProvider,
	type NotificationProvider,
	type NotificationProviderInput,
} from "./services/notification-provider";
import {
	branchStaffUserIds,
	cleanupNotifications,
	createAppointmentReminders,
	dispatchNotifications,
	listMyNotifications,
	markAllNotificationsRead,
	markNotificationRead,
	notify,
	unreadNotificationCount,
} from "./services/notifications";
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

type NotificationInsert = typeof notifications.$inferInsert;

async function insertNotification(
	overrides: Partial<NotificationInsert> & {
		recipientUserId: string;
		dedupeKey: string;
	},
) {
	return one(
		await db
			.insert(notifications)
			.values({
				type: "APPOINTMENT_REMINDER",
				title: "Appointment reminder",
				body: "Your fitting is soon.",
				...overrides,
			})
			.returning(),
	);
}

async function inTransaction(
	entries: Parameters<typeof notify>[1],
): Promise<number> {
	return await db.transaction(async (tx) => notify(tx, entries));
}

function collectingProvider(delayMs = 0) {
	const sent: NotificationProviderInput[] = [];
	const provider: NotificationProvider = {
		name: "test",
		async send(input) {
			if (delayMs > 0) {
				await new Promise((resolve) => setTimeout(resolve, delayMs));
			}
			sent.push(input);
		},
	};
	return { provider, sent };
}

const failingProvider: NotificationProvider = {
	name: "failing",
	async send() {
		throw new Error("provider down");
	},
};

describe("notify", () => {
	test("inserts one row per recipient and ignores duplicate dedupe keys", async () => {
		const first = await createCustomer(db);
		const second = await createCustomer(db);
		const entries = [first, second].map((customer, index) => ({
			recipientUserId: customer.userId,
			type: "SALE_PAID" as const,
			title: "Payment received",
			body: "We received your payment.",
			entityType: "SALE",
			entityId: "sale-1",
			dedupeKey: `SALE_PAID:sale-1:${index}`,
		}));

		expect(await inTransaction(entries)).toBe(2);
		expect(await inTransaction(entries)).toBe(0);

		const [total] = await db
			.select({ total: count() })
			.from(notifications)
			.where(eq(notifications.entityId, "sale-1"));
		expect(total?.total).toBe(2);
	});
});

describe("staff recipients", () => {
	test("reach OWNER globally plus the branch's OWNER/MANAGER/SALES", async () => {
		const branch = await createBranch(db, "Chuka Main");
		const otherBranch = await createBranch(db, "Chuka Annex");
		const owner = await createStaff(db, { role: "OWNER", branchId: null });
		const manager = await createStaff(db, {
			role: "MANAGER",
			branchId: branch.id,
		});
		const sales = await createStaff(db, { role: "SALES", branchId: branch.id });
		const inventory = await createStaff(db, {
			role: "INVENTORY",
			branchId: branch.id,
		});
		const otherManager = await createStaff(db, {
			role: "MANAGER",
			branchId: otherBranch.id,
		});

		const ids = await branchStaffUserIds(db, branch.id, [
			"OWNER",
			"MANAGER",
			"SALES",
		]);

		expect(ids.sort()).toEqual(
			[owner.userId, manager.userId, sales.userId].sort(),
		);
		expect(ids).not.toContain(inventory.userId);
		expect(ids).not.toContain(otherManager.userId);
	});
});

describe("dispatch", () => {
	test("marks SENT and never resends a delivered row", async () => {
		const customer = await createCustomer(db);
		const row = await insertNotification({
			recipientUserId: customer.userId,
			dedupeKey: "DISPATCH:once",
		});
		const { provider, sent } = collectingProvider();

		const first = await dispatchNotifications(db, provider);
		expect(first).toEqual({ sent: 1, failed: 0, skipped: 0 });
		expect(sent).toHaveLength(1);
		expect(sent[0]?.to).toBe(`${customer.userId}@example.com`);

		const second = await dispatchNotifications(db, provider);
		expect(second).toEqual({ sent: 0, failed: 0, skipped: 0 });
		expect(sent).toHaveLength(1);

		const [stored] = await db
			.select()
			.from(notifications)
			.where(eq(notifications.id, row.id));
		expect(stored?.deliveryStatus).toBe("SENT");
		expect(stored?.sentAt).not.toBeNull();
	});

	test("records FAILED, retries up to maxAttempts and then skips", async () => {
		const customer = await createCustomer(db);
		const row = await insertNotification({
			recipientUserId: customer.userId,
			dedupeKey: "DISPATCH:fail",
		});

		expect(
			await dispatchNotifications(db, failingProvider, { maxAttempts: 2 }),
		).toEqual({ sent: 0, failed: 1, skipped: 0 });
		expect(
			await dispatchNotifications(db, failingProvider, { maxAttempts: 2 }),
		).toEqual({ sent: 0, failed: 1, skipped: 0 });
		expect(
			await dispatchNotifications(db, failingProvider, { maxAttempts: 2 }),
		).toEqual({ sent: 0, failed: 0, skipped: 1 });

		const [stored] = await db
			.select()
			.from(notifications)
			.where(eq(notifications.id, row.id));
		expect(stored?.deliveryStatus).toBe("SKIPPED");
		expect(stored?.deliveryAttempts).toBe(2);
		expect(stored?.deliveryError).toContain("provider down");

		const { provider, sent } = collectingProvider();
		expect(
			await dispatchNotifications(db, provider, { maxAttempts: 2 }),
		).toEqual({ sent: 0, failed: 0, skipped: 0 });
		expect(sent).toHaveLength(0);
	});

	test("two concurrent dispatchers send a row at most once", async () => {
		const customer = await createCustomer(db);
		await insertNotification({
			recipientUserId: customer.userId,
			dedupeKey: "DISPATCH:concurrent",
		});
		const { provider, sent } = collectingProvider(50);

		const [first, second] = await Promise.all([
			dispatchNotifications(db, provider),
			dispatchNotifications(db, provider),
		]);

		expect(first.sent + second.sent).toBe(1);
		expect(sent).toHaveLength(1);

		const [stored] = await db
			.select()
			.from(notifications)
			.where(eq(notifications.dedupeKey, "DISPATCH:concurrent"));
		expect(stored?.deliveryStatus).toBe("SENT");
	});
});

describe("appointment reminders", () => {
	test("dedupes per appointment and ignores appointments outside the window", async () => {
		const branch = await createBranch(db, "Chuka Main");
		const customer = await createCustomer(db);
		const profile = one(
			await db
				.insert(customerProfiles)
				.values({ userId: customer.userId })
				.returning(),
		);
		const now = new Date("2027-01-04T09:00:00Z");
		const soon = one(
			await db
				.insert(appointments)
				.values({
					branchId: branch.id,
					customerProfileId: profile.id,
					startAt: new Date(now.getTime() + 2 * 60 * 60 * 1000),
					endAt: new Date(now.getTime() + 2.75 * 60 * 60 * 1000),
				})
				.returning(),
		);
		await db.insert(appointments).values({
			branchId: branch.id,
			customerProfileId: profile.id,
			startAt: new Date(now.getTime() + 48 * 60 * 60 * 1000),
			endAt: new Date(now.getTime() + 49 * 60 * 60 * 1000),
		});

		expect(await createAppointmentReminders(db, { now })).toEqual({
			created: 1,
			skipped: 0,
		});
		expect(await createAppointmentReminders(db, { now })).toEqual({
			created: 0,
			skipped: 1,
		});

		const rows = await db
			.select()
			.from(notifications)
			.where(eq(notifications.type, "APPOINTMENT_REMINDER"));
		expect(rows).toHaveLength(1);
		expect(rows[0]?.recipientUserId).toBe(customer.userId);
		expect(rows[0]?.dedupeKey).toBe(`REMINDER:${soon.id}`);
	});
});

describe("retention", () => {
	test("cleanup deletes only rows older than the retention window", async () => {
		const customer = await createCustomer(db);
		const now = new Date("2027-06-01T00:00:00Z");
		await insertNotification({
			recipientUserId: customer.userId,
			dedupeKey: "RETENTION:old",
			createdAt: new Date(now.getTime() - 200 * 24 * 60 * 60 * 1000),
		});
		await insertNotification({
			recipientUserId: customer.userId,
			dedupeKey: "RETENTION:new",
			createdAt: new Date(now.getTime() - 10 * 24 * 60 * 60 * 1000),
		});

		expect(await cleanupNotifications(db, { now })).toBe(1);

		const remaining = await db.select().from(notifications);
		expect(remaining).toHaveLength(1);
		expect(remaining[0]?.dedupeKey).toBe("RETENTION:new");
	});
});

describe("inbox isolation", () => {
	test("a user can only list, count and mark their own notifications", async () => {
		const first = await createCustomer(db);
		const second = await createCustomer(db);
		const firstRow = await insertNotification({
			recipientUserId: first.userId,
			dedupeKey: "INBOX:first",
		});
		const secondRow = await insertNotification({
			recipientUserId: second.userId,
			dedupeKey: "INBOX:second",
		});

		const listed = await listMyNotifications(db, first.userId, {
			limit: 10,
			offset: 0,
		});
		expect(listed.map((row) => row.id)).toEqual([firstRow.id]);

		expect(await unreadNotificationCount(db, first.userId)).toBe(1);
		await expect(
			markNotificationRead(db, first.userId, secondRow.id),
		).rejects.toThrow("Notification not found");

		expect(await markAllNotificationsRead(db, first.userId)).toBe(1);
		expect(await unreadNotificationCount(db, first.userId)).toBe(0);
		expect(await unreadNotificationCount(db, second.userId)).toBe(1);
	});

	test("the router scopes every procedure to the session user", async () => {
		const first = await createCustomer(db);
		const second = await createCustomer(db);
		await insertNotification({
			recipientUserId: first.userId,
			dedupeKey: "ROUTER:first",
		});
		const secondRow = await insertNotification({
			recipientUserId: second.userId,
			dedupeKey: "ROUTER:second",
		});

		const caller = createCaller(db, first.session);
		const mine = await caller.notifications.mine({ limit: 10, offset: 0 });
		expect(mine).toHaveLength(1);
		expect(mine[0]?.recipientUserId).toBe(first.userId);
		expect(await caller.notifications.unreadCount()).toBe(1);

		await expect(
			caller.notifications.markRead({ id: secondRow.id }),
		).rejects.toMatchObject({ code: "NOT_FOUND" });

		expect(await caller.notifications.markAllRead()).toBe(1);
		expect(await caller.notifications.unreadCount()).toBe(0);
	});
});

describe("provider selection", () => {
	test("uses the console provider without a key and email with one", () => {
		expect(getNotificationProvider({}).name).toBe("console");
		expect(
			getNotificationProvider({ RESEND_API_KEY: "re_test_key" }).name,
		).toBe("resend");
		expect(
			getNotificationProvider({
				RESEND_API_KEY: "re_test_key",
				NOTIFICATION_FROM_EMAIL: "notices@example.com",
			}).name,
		).toBe("resend");
	});
});

describe("jobs runner", () => {
	test("continues after a failing job and reports the failure", async () => {
		const lines: string[] = [];
		const ran: string[] = [];

		const summary = await runJobs(
			[
				{
					name: "first",
					run: async () => {
						ran.push("first");
						return { ok: 1 };
					},
				},
				{
					name: "broken",
					run: async () => {
						ran.push("broken");
						throw new Error("job exploded");
					},
				},
				{
					name: "last",
					run: async () => {
						ran.push("last");
						return "done";
					},
				},
			],
			(line) => lines.push(line),
		);

		expect(ran).toEqual(["first", "broken", "last"]);
		expect(summary.failed).toBe(1);
		expect(summary.results.map((result) => result.ok)).toEqual([
			true,
			false,
			true,
		]);
		expect(lines).toHaveLength(3);
		expect(JSON.parse(lines[1] ?? "{}")).toMatchObject({
			job: "broken",
			ok: false,
			error: "job exploded",
		});
	});
});
