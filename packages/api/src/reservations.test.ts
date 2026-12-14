import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import {
	branches,
	type branchSettings,
} from "@jamcas-boutique/db/schema/branches";
import {
	categories,
	products,
	productVariants,
} from "@jamcas-boutique/db/schema/catalogue";
import { customerProfiles } from "@jamcas-boutique/db/schema/customers";
import { inventory } from "@jamcas-boutique/db/schema/inventory";
import { notifications } from "@jamcas-boutique/db/schema/notifications";
import {
	appointments,
	reservationAllocations,
	reservationItems,
	reservationPayments,
	reservationStatusHistory,
	reservations,
} from "@jamcas-boutique/db/schema/reservations";
import { and, asc, eq } from "drizzle-orm";

import {
	cancelReservation,
	completeReservation,
	createReservation,
	expireReservations,
	markNoShow,
	markReady,
	overrideStatus,
} from "./services/reservations";
import {
	createBranch,
	createBranchSettings,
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

/** Monday 2027-01-04; Sunday 2027-01-03 is closed by default (closed_weekdays [0]). */
const MONDAY = "2027-01-04";
const SUNDAY = "2027-01-03";

/** Nairobi is UTC+3 (no DST), so tests can build local wall-clock instants. */
const at = (date: string, time: string) => new Date(`${date}T${time}:00+03:00`);

/** Calendar date in the branch timezone, for "today" availability tests. */
function todayInNairobi() {
	const parts = new Intl.DateTimeFormat("en-US", {
		timeZone: "Africa/Nairobi",
		year: "numeric",
		month: "2-digit",
		day: "2-digit",
	}).formatToParts(new Date());
	const value = (type: string) =>
		parts.find((part) => part.type === type)?.value ?? "";
	return `${value("year")}-${value("month")}-${value("day")}`;
}

type BranchFixtureOptions = {
	name?: string;
	stock?: number;
	settings?: Partial<typeof branchSettings.$inferInsert>;
};

async function branchFixture(options: BranchFixtureOptions = {}) {
	const branch = await createBranch(db, options.name ?? "Chuka Main");
	const settings = await createBranchSettings(db, branch.id, options.settings);

	const category = one(
		await db
			.insert(categories)
			.values({ name: "Dresses", slug: `dresses-${randomUUID()}` })
			.returning(),
	);
	const product = one(
		await db
			.insert(products)
			.values({
				styleNumber: `JB-${randomUUID().slice(0, 8)}`,
				slug: `p-${randomUUID().slice(0, 8)}`,
				name: "Aurora Maxi Dress",
				categoryId: category.id,
				basePriceMinor: 850_000,
			})
			.returning(),
	);
	const variant = one(
		await db
			.insert(productVariants)
			.values({
				productId: product.id,
				sku: `SKU-${randomUUID().slice(0, 8)}`,
				size: "M",
				colour: "Emerald",
			})
			.returning(),
	);
	const inventoryRow = one(
		await db
			.insert(inventory)
			.values({
				variantId: variant.id,
				branchId: branch.id,
				quantityOnHand: options.stock ?? 5,
				quantityReserved: 0,
			})
			.returning(),
	);

	return {
		branch,
		settings,
		category,
		product,
		variant,
		inventory: inventoryRow,
	};
}

async function book(
	fixture: Awaited<ReturnType<typeof branchFixture>>,
	customer: Awaited<ReturnType<typeof createCustomer>>,
	input: {
		date?: string;
		start?: string;
		quantity?: number;
		fullName?: string;
		phone?: string;
		priority?: boolean;
	} = {},
) {
	const caller = createCaller(db, customer.session);
	return await caller.reservations.create({
		branchId: fixture.branch.id,
		startAt: at(input.date ?? MONDAY, input.start ?? "10:30").toISOString(),
		items: [{ variantId: fixture.variant.id, quantity: input.quantity ?? 1 }],
		fullName: input.fullName,
		phone: input.phone,
		priority: input.priority,
	});
}

async function reserved(fixture: Awaited<ReturnType<typeof branchFixture>>) {
	const [row] = await db
		.select({ quantityReserved: inventory.quantityReserved })
		.from(inventory)
		.where(
			and(
				eq(inventory.variantId, fixture.variant.id),
				eq(inventory.branchId, fixture.branch.id),
			),
		);
	return row?.quantityReserved;
}

async function reservationRow(reservationId: string) {
	return one(
		await db
			.select()
			.from(reservations)
			.where(eq(reservations.id, reservationId)),
	);
}

async function history(reservationId: string) {
	return await db
		.select()
		.from(reservationStatusHistory)
		.where(eq(reservationStatusHistory.reservationId, reservationId))
		.orderBy(asc(reservationStatusHistory.createdAt));
}

async function allocationRows(reservationId: string) {
	return await db
		.select({
			allocation: reservationAllocations,
			item: reservationItems,
		})
		.from(reservationAllocations)
		.innerJoin(
			reservationItems,
			eq(reservationItems.id, reservationAllocations.reservationItemId),
		)
		.where(eq(reservationItems.reservationId, reservationId));
}

describe("availability", () => {
	test("is closed on Sunday by default and returns no slots", async () => {
		const fixture = await branchFixture();
		const caller = createCaller(db);

		const result = await caller.reservations.availability({
			branchId: fixture.branch.id,
			date: SUNDAY,
		});

		expect(result).toMatchObject({
			closed: true,
			capacity: 2,
			timezone: "Africa/Nairobi",
			slots: [],
		});
	});

	test("builds 45-minute slots from opening to closing in branch time", async () => {
		const fixture = await branchFixture();
		const caller = createCaller(db);

		const result = await caller.reservations.availability({
			branchId: fixture.branch.id,
			date: MONDAY,
		});

		expect(result.closed).toBe(false);
		expect(result.slots).toHaveLength(12);
		expect(result.slots[0]?.startAt.toISOString()).toBe(
			"2027-01-04T06:00:00.000Z",
		);
		expect(result.slots[0]?.endAt.toISOString()).toBe(
			"2027-01-04T06:45:00.000Z",
		);
		expect(result.slots.at(-1)?.startAt.toISOString()).toBe(
			"2027-01-04T14:15:00.000Z",
		);
		expect(result.slots.at(-1)?.endAt.toISOString()).toBe(
			"2027-01-04T15:00:00.000Z",
		);
	});

	test("reduces remaining capacity for overlapping appointments", async () => {
		const fixture = await branchFixture();
		const customer = await createCustomer(db);
		const profile = one(
			await db
				.insert(customerProfiles)
				.values({ userId: customer.userId })
				.returning(),
		);
		// Off-grid appointment overlapping both 10:30 and 11:15 slots.
		await db.insert(appointments).values({
			branchId: fixture.branch.id,
			customerProfileId: profile.id,
			startAt: at(MONDAY, "10:45"),
			endAt: at(MONDAY, "11:30"),
		});

		const caller = createCaller(db);
		const result = await caller.reservations.availability({
			branchId: fixture.branch.id,
			date: MONDAY,
		});
		const remainingAt = (time: string) =>
			result.slots.find(
				(slot) => slot.startAt.toISOString() === at(MONDAY, time).toISOString(),
			)?.remaining;

		expect(remainingAt("09:45")).toBe(2);
		expect(remainingAt("10:30")).toBe(1);
		expect(remainingAt("11:15")).toBe(1);
	});

	test("excludes slots that have already started today", async () => {
		const fixture = await branchFixture({
			settings: {
				openingTime: "00:00",
				closingTime: "23:59",
				closedWeekdays: [],
			},
		});
		const today = todayInNairobi();
		const opening = at(today, "00:00").getTime();
		const closing = at(today, "23:59").getTime();
		const slotMs = 45 * 60_000;
		const grid: number[] = [];
		for (let start = opening; start + slotMs <= closing; start += slotMs) {
			grid.push(start);
		}

		const before = Date.now();
		const result = await createCaller(db).reservations.availability({
			branchId: fixture.branch.id,
			date: today,
		});
		const after = Date.now();
		const starts = new Set(result.slots.map((slot) => slot.startAt.getTime()));

		for (const start of grid) {
			if (start <= before) {
				expect(starts.has(start)).toBe(false);
			}
			if (start > after) {
				expect(starts.has(start)).toBe(true);
			}
		}
	});
});

describe("create", () => {
	test("rejects an inactive branch", async () => {
		const fixture = await branchFixture();
		await db
			.update(branches)
			.set({ active: false })
			.where(eq(branches.id, fixture.branch.id));
		const customer = await createCustomer(db);

		await expect(book(fixture, customer)).rejects.toMatchObject({
			code: "BAD_REQUEST",
		});
	});

	test("rejects empty items", async () => {
		const fixture = await branchFixture();
		const customer = await createCustomer(db);

		await expect(
			createReservation(db, {
				customerUserId: customer.userId,
				branchId: fixture.branch.id,
				startAt: at(MONDAY, "10:30"),
				items: [],
			}),
		).rejects.toMatchObject({ code: "BAD_REQUEST" });
	});

	test("rejects out-of-hours and off-grid slots", async () => {
		const fixture = await branchFixture();
		const customer = await createCustomer(db);

		await expect(
			book(fixture, customer, { start: "08:00" }),
		).rejects.toMatchObject({ code: "BAD_REQUEST" });
		await expect(
			book(fixture, customer, { start: "09:10" }),
		).rejects.toMatchObject({ code: "BAD_REQUEST" });
		await expect(
			book(fixture, customer, { start: "17:30" }),
		).rejects.toMatchObject({ code: "BAD_REQUEST" });
	});

	test("rejects a closed day", async () => {
		const fixture = await branchFixture();
		const customer = await createCustomer(db);
		const caller = createCaller(db, customer.session);

		await expect(
			caller.reservations.create({
				branchId: fixture.branch.id,
				startAt: at(SUNDAY, "10:30").toISOString(),
				items: [{ variantId: fixture.variant.id, quantity: 1 }],
			}),
		).rejects.toMatchObject({ code: "BAD_REQUEST" });
	});

	test("rejects insufficient stock without holding anything", async () => {
		const fixture = await branchFixture({ stock: 1 });
		const customer = await createCustomer(db);

		await expect(
			book(fixture, customer, { quantity: 2 }),
		).rejects.toMatchObject({ code: "CONFLICT" });

		expect(await reserved(fixture)).toBe(0);
		expect(
			await db
				.select()
				.from(reservations)
				.where(eq(reservations.status, "CONFIRMED")),
		).toHaveLength(0);
	});

	test("uses PENDING when the branch requires confirmation", async () => {
		const fixture = await branchFixture({
			settings: { requiresReservationConfirmation: true },
		});
		const customer = await createCustomer(db);

		const created = await book(fixture, customer);

		expect(created.status).toBe("PENDING");
		expect(await reserved(fixture)).toBe(1);
	});
});

describe("allocation", () => {
	test("holds stock and records the reservation, items, allocation and history", async () => {
		const fixture = await branchFixture();
		const customer = await createCustomer(db, { fullName: "Wanjiku Kamau" });

		const created = await book(fixture, customer, {
			quantity: 2,
			fullName: "Wanjiku Kamau",
		});

		expect(created.status).toBe("CONFIRMED");
		expect(created.reference).toMatch(/^RSV-20270104-[0-9A-F]{8}$/);
		expect(created.appointment.startAt.toISOString()).toBe(
			at(MONDAY, "10:30").toISOString(),
		);
		expect(created.appointment.endAt.toISOString()).toBe(
			at(MONDAY, "11:15").toISOString(),
		);
		expect(created.expiresAt?.toISOString()).toBe(
			at(MONDAY, "11:45").toISOString(),
		);
		expect(created.customerProfile.fullName).toBe("Wanjiku Kamau");
		expect(created.items).toHaveLength(1);
		expect(created.items[0]).toMatchObject({
			variantId: fixture.variant.id,
			quantity: 2,
			status: "ALLOCATED",
		});

		expect(await reserved(fixture)).toBe(2);

		const allocations = await allocationRows(created.id);
		expect(allocations).toHaveLength(1);
		expect(allocations[0]?.allocation).toMatchObject({
			quantity: 2,
			releasedAt: null,
		});

		const entries = await history(created.id);
		expect(entries).toHaveLength(1);
		expect(entries[0]).toMatchObject({
			fromStatus: null,
			toStatus: "CONFIRMED",
			actorUserId: customer.userId,
		});

		const caller = createCaller(db);
		const availability = await caller.inventory.availability({
			variantId: fixture.variant.id,
			branchId: fixture.branch.id,
		});
		expect(availability).toMatchObject({
			onHand: 5,
			reserved: 2,
			available: 3,
		});
	});

	test("notifies the customer and branch staff once per reservation event", async () => {
		const fixture = await branchFixture();
		const owner = await createStaff(db, { role: "OWNER", branchId: null });
		const sales = await createStaff(db, {
			role: "SALES",
			branchId: fixture.branch.id,
		});
		const customer = await createCustomer(db, { fullName: "Wanjiku Kamau" });

		const created = await book(fixture, customer);

		const rows = await db
			.select()
			.from(notifications)
			.where(eq(notifications.entityId, created.id));
		expect(
			rows
				.filter((row) => row.recipientUserId === customer.userId)
				.map((row) => row.type),
		).toEqual(["RESERVATION_CONFIRMED"]);
		expect(
			rows
				.filter((row) => row.type === "STAFF_NEW_RESERVATION")
				.map((row) => row.recipientUserId)
				.sort(),
		).toEqual([sales.userId, owner.userId].sort());

		await markReady(db, {
			reservationId: created.id,
			actorUserId: sales.userId,
		});

		const ready = await db
			.select()
			.from(notifications)
			.where(
				and(
					eq(notifications.entityId, created.id),
					eq(notifications.type, "RESERVATION_READY"),
				),
			);
		expect(ready).toHaveLength(1);
		expect(ready[0]?.recipientUserId).toBe(customer.userId);
	});
});

describe("concurrency", () => {
	test("only one of two simultaneous bookings gets the last unit", async () => {
		const fixture = await branchFixture({ stock: 1 });
		const first = await createCustomer(db);
		const second = await createCustomer(db);

		const results = await Promise.allSettled([
			book(fixture, first),
			book(fixture, second),
		]);

		const fulfilled = results.filter((result) => result.status === "fulfilled");
		const rejected = results.flatMap((result) =>
			result.status === "rejected" ? [result.reason] : [],
		);
		expect(fulfilled).toHaveLength(1);
		expect(rejected).toHaveLength(1);
		expect(rejected[0]).toMatchObject({ code: "CONFLICT" });
		expect(await reserved(fixture)).toBe(1);
	});

	test("fitting capacity of two rejects the third overlapping booking", async () => {
		const fixture = await branchFixture({
			stock: 10,
			settings: { fittingCapacity: 2 },
		});
		const owner = await createCustomer(db);
		const profile = one(
			await db
				.insert(customerProfiles)
				.values({ userId: owner.userId })
				.returning(),
		);
		// An existing off-grid appointment overlaps both 10:30 and 11:15.
		await db.insert(appointments).values({
			branchId: fixture.branch.id,
			customerProfileId: profile.id,
			startAt: at(MONDAY, "10:45"),
			endAt: at(MONDAY, "11:30"),
		});

		const first = await createCustomer(db);
		const second = await createCustomer(db);
		const third = await createCustomer(db);

		const results = await Promise.allSettled([
			book(fixture, first, { start: "10:30" }),
			book(fixture, second, { start: "10:30" }),
			book(fixture, third, { start: "11:15" }),
		]);

		expect(
			results.filter((result) => result.status === "fulfilled"),
		).toHaveLength(2);
		expect(
			results.filter((result) => result.status === "rejected"),
		).toHaveLength(1);
		expect(await reserved(fixture)).toBe(2);
	});
});

describe("cancel, complete and no-show", () => {
	test("cancel releases exactly once and a second cancel is a no-op", async () => {
		const fixture = await branchFixture();
		const customer = await createCustomer(db);
		const created = await book(fixture, customer, { quantity: 2 });
		const caller = createCaller(db, customer.session);

		const cancelled = await caller.reservations.cancel({
			reservationId: created.id,
		});
		expect(cancelled.status).toBe("CANCELLED");
		expect(await reserved(fixture)).toBe(0);

		const allocations = await allocationRows(created.id);
		expect(allocations.every((row) => row.allocation.releasedAt !== null)).toBe(
			true,
		);
		const items = await db
			.select()
			.from(reservationItems)
			.where(eq(reservationItems.reservationId, created.id));
		expect(items.every((item) => item.status === "RELEASED")).toBe(true);
		expect((await reservationRow(created.id)).status).toBe("CANCELLED");

		const second = await caller.reservations.cancel({
			reservationId: created.id,
		});
		expect(second.alreadyCancelled).toBe(true);
		expect(await reserved(fixture)).toBe(0);
		expect(await history(created.id)).toHaveLength(2);
	});

	test("complete releases the hold and completes the appointment", async () => {
		const fixture = await branchFixture();
		const customer = await createCustomer(db);
		const created = await book(fixture, customer);
		const inventoryStaff = await createStaff(db, {
			role: "INVENTORY",
			branchId: fixture.branch.id,
		});
		const sales = await createStaff(db, {
			role: "SALES",
			branchId: fixture.branch.id,
		});

		await createCaller(db, inventoryStaff.session).reservations.markReady({
			reservationId: created.id,
		});
		const completed = await createCaller(
			db,
			sales.session,
		).reservations.complete({ reservationId: created.id });

		expect(completed.status).toBe("COMPLETED");
		expect(await reserved(fixture)).toBe(0);
		const appointment = one(
			await db
				.select()
				.from(appointments)
				.where(eq(appointments.id, created.appointment.id)),
		);
		expect(appointment.status).toBe("COMPLETED");
	});

	test("no-show releases the hold and marks the appointment", async () => {
		const fixture = await branchFixture();
		const customer = await createCustomer(db);
		const created = await book(fixture, customer);
		const manager = await createStaff(db, {
			role: "MANAGER",
			branchId: fixture.branch.id,
		});

		const noShow = await createCaller(db, manager.session).reservations.noShow({
			reservationId: created.id,
		});

		expect(noShow.status).toBe("NO_SHOW");
		expect(await reserved(fixture)).toBe(0);
		const appointment = one(
			await db
				.select()
				.from(appointments)
				.where(eq(appointments.id, created.appointment.id)),
		);
		expect(appointment.status).toBe("NO_SHOW");
	});

	test("service-level complete and no-show also release exactly once", async () => {
		const fixture = await branchFixture();
		const customer = await createCustomer(db);
		const first = await book(fixture, customer, { start: "10:30" });
		const second = await book(fixture, customer, { start: "11:15" });

		await completeReservation(db, {
			reservationId: first.id,
			actorUserId: customer.userId,
		});
		await markNoShow(db, {
			reservationId: second.id,
			actorUserId: customer.userId,
		});

		expect(await reserved(fixture)).toBe(0);
		await expect(
			cancelReservation(db, {
				reservationId: first.id,
				actorUserId: customer.userId,
			}),
		).rejects.toMatchObject({ code: "CONFLICT" });
	});
});

describe("expiry", () => {
	test("is idempotent, releases once and leaves non-expired reservations alone", async () => {
		const fixture = await branchFixture({ stock: 5 });
		const customer = await createCustomer(db);
		const expiring = await book(fixture, customer, { start: "10:30" });
		const live = await book(fixture, customer, { start: "11:15" });

		await db
			.update(reservations)
			.set({ expiresAt: new Date(Date.now() - 60_000) })
			.where(eq(reservations.id, expiring.id));

		const firstRun = await expireReservations(db);
		expect(firstRun).toEqual({ expired: 1, skipped: 0 });

		const secondRun = await expireReservations(db);
		expect(secondRun).toEqual({ expired: 0, skipped: 0 });

		expect((await reservationRow(expiring.id)).status).toBe("EXPIRED");
		expect((await reservationRow(live.id)).status).toBe("CONFIRMED");
		expect(await reserved(fixture)).toBe(1);

		const allocations = await allocationRows(expiring.id);
		expect(allocations.every((row) => row.allocation.releasedAt !== null)).toBe(
			true,
		);
		const entries = await history(expiring.id);
		expect(entries.at(-1)).toMatchObject({
			fromStatus: "CONFIRMED",
			toStatus: "EXPIRED",
			actorUserId: null,
		});
	});

	test("caps a PENDING hold at pending_expiry_hours and expires it", async () => {
		const fixture = await branchFixture({
			settings: {
				requiresReservationConfirmation: true,
				pendingExpiryHours: 24,
			},
		});
		const customer = await createCustomer(db);
		const before = Date.now();
		const created = await book(fixture, customer);
		const after = Date.now();

		expect(created.status).toBe("PENDING");
		const dayMs = 24 * 3_600_000;
		const expires = created.expiresAt?.getTime() ?? 0;
		expect(expires).toBeGreaterThanOrEqual(before + dayMs);
		expect(expires).toBeLessThanOrEqual(after + dayMs);

		// The appointment is in 2027, so the 24h cap is what expires it.
		const result = await expireReservations(db, {
			now: new Date(expires + 1000),
		});
		expect(result).toEqual({ expired: 1, skipped: 0 });
		expect((await reservationRow(created.id)).status).toBe("EXPIRED");
		expect(await reserved(fixture)).toBe(0);
	});
});

describe("priority reservations", () => {
	test("exposes the branch priority fee in availability", async () => {
		const fixture = await branchFixture({
			settings: { priorityFeeMinor: 5_000 },
		});
		const result = await createCaller(db).reservations.availability({
			branchId: fixture.branch.id,
			date: MONDAY,
		});
		expect(result.priorityFeeMinor).toBe(5_000);
	});

	test("takes the one extra fitting slot and stays PENDING until paid", async () => {
		const fixture = await branchFixture({
			stock: 10,
			settings: { fittingCapacity: 2 },
		});
		const first = await book(fixture, await createCustomer(db));
		const second = await book(fixture, await createCustomer(db));
		expect(first.status).toBe("CONFIRMED");
		expect(second.status).toBe("CONFIRMED");

		// A normal booking is rejected once the two normal slots are taken.
		await expect(book(fixture, await createCustomer(db))).rejects.toMatchObject(
			{ code: "CONFLICT" },
		);

		const priority = await book(fixture, await createCustomer(db), {
			priority: true,
		});
		expect(priority.status).toBe("PENDING");
		expect(priority.priorityFeeStatus).toBe("PENDING");
		expect(priority.priorityFeeMinor).toBe(20_000);
		expect(priority.priorityInstructions).toMatchObject({
			amountMinor: 20_000,
			provider: "MOCK",
			reference: priority.reference,
			providerReference: `MOCK-${priority.reference}`,
		});

		const payment = one(
			await db
				.select()
				.from(reservationPayments)
				.where(eq(reservationPayments.reservationId, priority.id)),
		);
		expect(payment.status).toBe("PENDING");
		expect(payment.amountMinor).toBe(20_000);

		// The extra slot is single: a second priority booking is rejected.
		await expect(
			book(fixture, await createCustomer(db), { priority: true }),
		).rejects.toMatchObject({ code: "CONFLICT" });
		expect(await reserved(fixture)).toBe(3);
	});

	test("never exceeds capacity + 1 priority bookings under concurrency", async () => {
		const fixture = await branchFixture({
			stock: 20,
			settings: { fittingCapacity: 2 },
		});
		const customers = await Promise.all(
			Array.from({ length: 4 }, () => createCustomer(db)),
		);

		const results = await Promise.allSettled(
			customers.map((customer) => book(fixture, customer, { priority: true })),
		);

		expect(
			results.filter((result) => result.status === "fulfilled"),
		).toHaveLength(3);
		expect(
			results.filter((result) => result.status === "rejected"),
		).toHaveLength(1);
		expect(await reserved(fixture)).toBe(3);
		expect(await db.select().from(reservations)).toHaveLength(3);
	});

	test("confirms the payment and reservation exactly once", async () => {
		const fixture = await branchFixture();
		const customer = await createCustomer(db);
		const created = await book(fixture, customer, { priority: true });
		const caller = createCaller(db, customer.session);

		const confirmed = await caller.reservations.confirmPriorityPayment({
			reference: created.reference,
		});
		expect(confirmed.outcome).toBe("CONFIRMED");
		expect(confirmed.reservation).toMatchObject({
			status: "CONFIRMED",
			priorityFeeStatus: "PAID",
		});
		expect(confirmed.payment).toMatchObject({
			status: "SUCCEEDED",
			amountMinor: 20_000,
		});
		expect(confirmed.payment?.paidAt).not.toBeNull();

		const again = await caller.reservations.confirmPriorityPayment({
			reference: created.reference,
		});
		expect(again.outcome).toBe("ALREADY_CONFIRMED");
		expect(await history(created.id)).toHaveLength(2);
	});

	test("expires an unpaid priority hold, releasing stock and the extra slot", async () => {
		const fixture = await branchFixture({
			stock: 5,
			settings: { fittingCapacity: 2 },
		});
		await book(fixture, await createCustomer(db));
		await book(fixture, await createCustomer(db));
		const priority = await book(fixture, await createCustomer(db), {
			priority: true,
		});
		expect(await reserved(fixture)).toBe(3);

		await db
			.update(reservations)
			.set({ expiresAt: new Date(Date.now() - 60_000) })
			.where(eq(reservations.id, priority.id));

		expect(await expireReservations(db)).toEqual({ expired: 1, skipped: 0 });
		const expired = await reservationRow(priority.id);
		expect(expired.status).toBe("EXPIRED");
		expect(expired.priorityFeeStatus).toBe("NONE");
		expect(expired.priorityFeeMinor).toBe(0);
		const payment = one(
			await db
				.select()
				.from(reservationPayments)
				.where(eq(reservationPayments.reservationId, priority.id)),
		);
		expect(payment.status).toBe("FAILED");
		expect(await reserved(fixture)).toBe(2);

		// The extra slot is free again for another priority booking.
		const replacement = await book(fixture, await createCustomer(db), {
			priority: true,
		});
		expect(replacement.status).toBe("PENDING");
	});

	test("refunds a paid fee when cancelled at least 24 hours ahead", async () => {
		const fixture = await branchFixture();
		const customer = await createCustomer(db);
		const created = await book(fixture, customer, { priority: true });
		const caller = createCaller(db, customer.session);
		await caller.reservations.confirmPriorityPayment({
			reference: created.reference,
		});

		const cancelled = await caller.reservations.cancel({
			reservationId: created.id,
		});
		expect(cancelled.status).toBe("CANCELLED");
		expect(cancelled.priorityFeeStatus).toBe("REFUNDED");
		expect(await reserved(fixture)).toBe(0);

		const payment = one(
			await db
				.select()
				.from(reservationPayments)
				.where(eq(reservationPayments.reservationId, created.id)),
		);
		expect(payment.status).toBe("REFUNDED");
		expect(payment.refundedAt).not.toBeNull();
		expect(payment.refundReference).toBe(`REFUND-PENDING:${payment.id}`);
	});

	test("forfeits a paid fee when cancelled within 24 hours", async () => {
		const fixture = await branchFixture();
		const customer = await createCustomer(db);
		const created = await book(fixture, customer, { priority: true });
		const caller = createCaller(db, customer.session);
		await caller.reservations.confirmPriorityPayment({
			reference: created.reference,
		});

		const soon = new Date(Date.now() + 3_600_000);
		await db
			.update(appointments)
			.set({ startAt: soon, endAt: new Date(soon.getTime() + 2_700_000) })
			.where(eq(appointments.id, created.appointment.id));

		const cancelled = await caller.reservations.cancel({
			reservationId: created.id,
		});
		expect(cancelled.priorityFeeStatus).toBe("FORFEITED");

		const payment = one(
			await db
				.select()
				.from(reservationPayments)
				.where(eq(reservationPayments.reservationId, created.id)),
		);
		// The money was kept, so the payment stays creditable at a later sale.
		expect(payment.status).toBe("SUCCEEDED");
	});

	test("only the owning customer or branch staff may confirm, and the reference must match", async () => {
		const fixture = await branchFixture();
		const customer = await createCustomer(db);
		const other = await createCustomer(db);
		const created = await book(fixture, customer, { priority: true });

		await expect(
			createCaller(db, other.session).reservations.confirmPriorityPayment({
				reference: created.reference,
			}),
		).rejects.toThrow("permission");

		await expect(
			createCaller(db, customer.session).reservations.confirmPriorityPayment({
				reference: created.reference,
				providerReference: "WRONG-REF",
			}),
		).rejects.toMatchObject({ code: "CONFLICT" });

		const sales = await createStaff(db, {
			role: "SALES",
			branchId: fixture.branch.id,
		});
		const confirmed = await createCaller(
			db,
			sales.session,
		).reservations.confirmPriorityPayment({ reference: created.reference });
		expect(confirmed.outcome).toBe("CONFIRMED");
	});
});

describe("reads", () => {
	test("mine returns only the signed-in customer's reservations", async () => {
		const fixture = await branchFixture();
		const first = await createCustomer(db);
		const second = await createCustomer(db);
		const created = await book(fixture, first, { start: "10:30" });
		await book(fixture, second, { start: "11:15" });

		const mine = await createCaller(db, first.session).reservations.mine();
		expect(mine).toHaveLength(1);
		expect(mine[0]?.id).toBe(created.id);
	});

	test("staffList is branch scoped and staffGet exposes history", async () => {
		const branchA = await branchFixture({ name: "Chuka Main" });
		const branchB = await branchFixture({ name: "Chuka Annex" });
		const customer = await createCustomer(db);
		const inA = await book(branchA, customer);
		const inB = await book(branchB, customer);
		const salesA = await createStaff(db, {
			role: "SALES",
			branchId: branchA.branch.id,
		});
		const owner = await createStaff(db, { role: "OWNER", branchId: null });

		const listA = await createCaller(db, salesA.session).reservations.staffList(
			{},
		);
		expect(listA.map((row) => row.id)).toEqual([inA.id]);

		const listOwner = await createCaller(
			db,
			owner.session,
		).reservations.staffList({});
		expect(new Set(listOwner.map((row) => row.id))).toEqual(
			new Set([inA.id, inB.id]),
		);

		const detail = await createCaller(db, salesA.session).reservations.staffGet(
			{ reservationId: inA.id },
		);
		expect(detail.history).toHaveLength(1);

		await expect(
			createCaller(db, salesA.session).reservations.staffGet({
				reservationId: inB.id,
			}),
		).rejects.toMatchObject({ code: "FORBIDDEN" });
	});

	test("staffList filters by Nairobi appointment date range", async () => {
		const fixture = await branchFixture({
			settings: { openingTime: "00:00", closingTime: "23:59" },
		});
		const customer = await createCustomer(db);
		// 00:45 Nairobi is 21:45 UTC on the previous day: a UTC calendar
		// filter would put it on the wrong date.
		const monday = await book(fixture, customer, {
			date: "2027-01-04",
			start: "00:45",
		});
		const tuesday = await book(fixture, customer, {
			date: "2027-01-05",
			start: "10:30",
		});
		const wednesday = await book(fixture, customer, {
			date: "2027-01-06",
			start: "10:30",
		});
		const staff = await createStaff(db, {
			role: "SALES",
			branchId: fixture.branch.id,
		});
		const caller = createCaller(db, staff.session);
		const ids = (rows: Array<{ id: string }>) =>
			rows.map((row) => row.id).sort();

		expect(
			ids(
				await caller.reservations.staffList({
					from: "2027-01-05",
					to: "2027-01-05",
				}),
			),
		).toEqual([tuesday.id]);

		expect(
			ids(
				await caller.reservations.staffList({
					from: "2027-01-04",
					to: "2027-01-05",
				}),
			),
		).toEqual([monday.id, tuesday.id].sort());

		expect(
			ids(await caller.reservations.staffList({ from: "2027-01-05" })),
		).toEqual([tuesday.id, wednesday.id].sort());

		expect(
			ids(await caller.reservations.staffList({ to: "2027-01-04" })),
		).toEqual([monday.id]);

		// The range applies before pagination: two pages of one, no overlap.
		const firstPage = await caller.reservations.staffList({
			from: "2027-01-04",
			to: "2027-01-06",
			limit: 1,
			offset: 0,
		});
		const secondPage = await caller.reservations.staffList({
			from: "2027-01-04",
			to: "2027-01-06",
			limit: 1,
			offset: 1,
		});
		expect(firstPage).toHaveLength(1);
		expect(secondPage).toHaveLength(1);
		expect(firstPage[0]?.id).not.toBe(secondPage[0]?.id);

		await expect(
			caller.reservations.staffList({
				from: "2027-01-06",
				to: "2027-01-04",
			}),
		).rejects.toMatchObject({ code: "BAD_REQUEST" });
	});

	test("staffList date range stays inside the caller's branch scope", async () => {
		const branchA = await branchFixture({ name: "Chuka Main" });
		const branchB = await branchFixture({ name: "Chuka Annex" });
		const customer = await createCustomer(db);
		const inA = await book(branchA, customer);
		await book(branchB, customer);
		const salesA = await createStaff(db, {
			role: "SALES",
			branchId: branchA.branch.id,
		});

		const list = await createCaller(db, salesA.session).reservations.staffList({
			from: MONDAY,
			to: MONDAY,
		});

		expect(list.map((row) => row.id)).toEqual([inA.id]);
	});

	test("staffGet exposes the inventory identity behind each allocation", async () => {
		const fixture = await branchFixture();
		const customer = await createCustomer(db);
		const created = await book(fixture, customer, { quantity: 2 });
		const sales = await createStaff(db, {
			role: "SALES",
			branchId: fixture.branch.id,
		});
		const caller = createCaller(db, sales.session);

		const detail = await caller.reservations.staffGet({
			reservationId: created.id,
		});
		expect(detail.allocations).toHaveLength(1);
		expect(detail.allocations[0]).toMatchObject({
			inventoryId: fixture.inventory.id,
			branchId: fixture.branch.id,
			branchName: "Chuka Main",
			variantId: fixture.variant.id,
			sku: fixture.variant.sku,
			size: "M",
			colour: "Emerald",
			quantity: 2,
			releasedAt: null,
		});

		await caller.reservations.complete({ reservationId: created.id });

		const released = await caller.reservations.staffGet({
			reservationId: created.id,
		});
		expect(released.allocations[0]?.releasedAt).toBeInstanceOf(Date);
	});
});

describe("authorization", () => {
	test("a customer cannot cancel another customer's reservation", async () => {
		const fixture = await branchFixture();
		const owner = await createCustomer(db);
		const other = await createCustomer(db);
		const created = await book(fixture, owner);

		await expect(
			createCaller(db, other.session).reservations.cancel({
				reservationId: created.id,
			}),
		).rejects.toMatchObject({ code: "FORBIDDEN" });

		expect((await reservationRow(created.id)).status).toBe("CONFIRMED");
		expect(await reserved(fixture)).toBe(1);
	});

	test("staff at branch A cannot act on a branch B reservation", async () => {
		const branchA = await branchFixture({ name: "Chuka Main" });
		const branchB = await branchFixture({ name: "Chuka Annex" });
		const customer = await createCustomer(db);
		const created = await book(branchB, customer);
		const inventoryA = await createStaff(db, {
			role: "INVENTORY",
			branchId: branchA.branch.id,
		});

		await expect(
			createCaller(db, inventoryA.session).reservations.markReady({
				reservationId: created.id,
			}),
		).rejects.toMatchObject({ code: "FORBIDDEN" });

		expect((await reservationRow(created.id)).status).toBe("CONFIRMED");
	});

	test("SALES cannot override but MANAGER can, with an audited reason", async () => {
		const fixture = await branchFixture();
		const customer = await createCustomer(db);
		const created = await book(fixture, customer);
		const sales = await createStaff(db, {
			role: "SALES",
			branchId: fixture.branch.id,
		});
		const manager = await createStaff(db, {
			role: "MANAGER",
			branchId: fixture.branch.id,
		});

		await expect(
			createCaller(db, sales.session).reservations.override({
				reservationId: created.id,
				status: "CANCELLED",
				reason: "Trying to override",
			}),
		).rejects.toMatchObject({ code: "FORBIDDEN" });

		const overridden = await createCaller(
			db,
			manager.session,
		).reservations.override({
			reservationId: created.id,
			status: "CANCELLED",
			reason: "Customer phoned to cancel",
		});

		expect(overridden.status).toBe("CANCELLED");
		expect(await reserved(fixture)).toBe(0);
		const entries = await history(created.id);
		expect(entries.at(-1)).toMatchObject({
			fromStatus: "CONFIRMED",
			toStatus: "CANCELLED",
			actorUserId: manager.userId,
			reason: "Customer phoned to cancel",
		});
	});

	test("override cannot re-activate a reservation whose allocations were released", async () => {
		const fixture = await branchFixture();
		const customer = await createCustomer(db);
		const created = await book(fixture, customer);
		const manager = await createStaff(db, {
			role: "MANAGER",
			branchId: fixture.branch.id,
		});
		const caller = createCaller(db, manager.session);

		await caller.reservations.override({
			reservationId: created.id,
			status: "CANCELLED",
			reason: "Customer phoned to cancel",
		});

		await expect(
			caller.reservations.override({
				reservationId: created.id,
				status: "CONFIRMED",
				reason: "Reinstating by mistake",
			}),
		).rejects.toMatchObject({ code: "CONFLICT" });

		expect((await reservationRow(created.id)).status).toBe("CANCELLED");
		expect(await reserved(fixture)).toBe(0);
	});

	test("override requires a reason", async () => {
		const fixture = await branchFixture();
		const customer = await createCustomer(db);
		const created = await book(fixture, customer);

		await expect(
			overrideStatus(db, {
				reservationId: created.id,
				toStatus: "READY",
				reason: "   ",
				actorUserId: customer.userId,
			}),
		).rejects.toMatchObject({ code: "BAD_REQUEST" });
	});
});
