import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import {
	categories,
	products,
	productVariants,
} from "@jamcas-boutique/db/schema/catalogue";
import { inventory } from "@jamcas-boutique/db/schema/inventory";
import {
	garmentUnits,
	reservationAllocationUnits,
	saleItemUnits,
	stockTransferItemUnits,
} from "@jamcas-boutique/db/schema/units";
import { and, eq } from "drizzle-orm";

import { MockPaymentProvider } from "./services/payments";
import {
	cancelReservation,
	createReservation,
	getReservationDetail,
} from "./services/reservations";
import { approveReturn, createReturn, receiveReturn } from "./services/returns";
import {
	cancelSale,
	confirmOnlinePayment,
	createOnlineCheckout,
	createPosSale,
	expireOnlineSales,
	getSale,
} from "./services/sales";
import {
	createTransfer,
	dispatchTransfer,
	receiveTransfer,
} from "./services/transfers";
import { receiveUnits } from "./services/units";
import {
	createBranch,
	createBranchSettings,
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

/** Monday 2027-01-04; the default branch is closed on Sundays. */
const RESERVATION_START = new Date("2027-01-04T10:30:00+03:00");
const PRICE_MINOR = 100_000;

async function seed(options: { units?: number } = {}) {
	const branch = await createBranch(db, "Chuka Main");
	await createBranchSettings(db, branch.id);
	const otherBranch = await createBranch(db, "Chuka Annex");
	await createBranchSettings(db, otherBranch.id);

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
				basePriceMinor: PRICE_MINOR,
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
				trackingMode: "SERIALIZED",
			})
			.returning(),
	);
	const staff = await createStaff(db, {
		role: "SALES",
		branchId: branch.id,
	});
	const otherStaff = await createStaff(db, {
		role: "SALES",
		branchId: otherBranch.id,
	});
	const customer = await createCustomer(db);
	const otherCustomer = await createCustomer(db);

	const received = await db.transaction((tx) =>
		receiveUnits(tx, {
			variantId: variant.id,
			branchId: branch.id,
			quantity: options.units ?? 2,
			actorUserId: staff.userId,
			reference: `GRN-${randomUUID()}`,
		}),
	);

	return {
		branch,
		otherBranch,
		product,
		variant,
		staff,
		otherStaff,
		customer,
		otherCustomer,
		units: received.units,
	};
}

type Fixture = Awaited<ReturnType<typeof seed>>;

async function inventoryRow(fixture: Fixture, branchId = fixture.branch.id) {
	const [row] = await db
		.select()
		.from(inventory)
		.where(
			and(
				eq(inventory.variantId, fixture.variant.id),
				eq(inventory.branchId, branchId),
			),
		);
	return row;
}

async function unitRows(fixture: Fixture) {
	return await db
		.select()
		.from(garmentUnits)
		.where(eq(garmentUnits.variantId, fixture.variant.id))
		.orderBy(garmentUnits.serial);
}

/**
 * The projection invariant: at each branch on-hand counts IN_STOCK and
 * RESERVED units, and reserved counts exactly the RESERVED units.
 */
async function expectProjections(
	fixture: Fixture,
	branchId = fixture.branch.id,
) {
	const row = await inventoryRow(fixture, branchId);
	const units = (await unitRows(fixture)).filter(
		(unit) => unit.branchId === branchId,
	);
	const countable = units.filter(
		(unit) => unit.status === "IN_STOCK" || unit.status === "RESERVED",
	);
	expect(row?.quantityOnHand ?? 0).toBe(countable.length);
	expect(row?.quantityReserved ?? 0).toBe(
		units.filter((unit) => unit.status === "RESERVED").length,
	);
}

function posSale(
	fixture: Fixture,
	quantity: number,
	customerProfileId?: string,
) {
	return createPosSale(db, {
		branchId: fixture.branch.id,
		idempotencyKey: `pos-${randomUUID()}`,
		items: [{ variantId: fixture.variant.id, quantity }],
		payments: [{ method: "CASH", amountMinor: PRICE_MINOR * quantity }],
		actorUserId: fixture.staff.userId,
		customerProfileId,
	});
}

describe("reservation unit allocation", () => {
	test("reserves serialized units and lets only one of two concurrent bookings win the last unit", async () => {
		const fixture = await seed({ units: 1 });

		const results = await Promise.allSettled([
			createReservation(db, {
				customerUserId: fixture.customer.userId,
				branchId: fixture.branch.id,
				startAt: RESERVATION_START,
				items: [{ variantId: fixture.variant.id, quantity: 1 }],
			}),
			createReservation(db, {
				customerUserId: fixture.otherCustomer.userId,
				branchId: fixture.branch.id,
				startAt: RESERVATION_START,
				items: [{ variantId: fixture.variant.id, quantity: 1 }],
			}),
		]);

		expect(
			results.filter((result) => result.status === "fulfilled"),
		).toHaveLength(1);
		const rejected = results.filter((result) => result.status === "rejected");
		expect(rejected).toHaveLength(1);
		expect(rejected[0]).toMatchObject({
			reason: { code: "CONFLICT" },
		});

		const units = await unitRows(fixture);
		expect(units.map((unit) => unit.status)).toEqual(["RESERVED"]);
		expect((await inventoryRow(fixture))?.quantityReserved).toBe(1);
		await expectProjections(fixture);
	});

	test("releases a reservation exactly once and keeps the unit serial in the detail", async () => {
		const fixture = await seed({ units: 2 });
		const reservation = await createReservation(db, {
			customerUserId: fixture.customer.userId,
			branchId: fixture.branch.id,
			startAt: RESERVATION_START,
			items: [{ variantId: fixture.variant.id, quantity: 2 }],
		});

		const detail = await getReservationDetail(db, reservation.id);
		expect(detail.allocations).toHaveLength(1);
		expect(detail.allocations[0]?.units).toHaveLength(2);
		expect(detail.allocations[0]?.units.map((unit) => unit.serial)).toEqual(
			(await unitRows(fixture)).map((unit) => unit.serial),
		);
		await expectProjections(fixture);

		const first = await cancelReservation(db, {
			reservationId: reservation.id,
			actorUserId: fixture.staff.userId,
		});
		const second = await cancelReservation(db, {
			reservationId: reservation.id,
			actorUserId: fixture.staff.userId,
		});
		expect(first.released).toBe(1); // one allocation row, holding two units
		expect(second.alreadyCancelled).toBe(true);

		const units = await unitRows(fixture);
		expect(units.every((unit) => unit.status === "IN_STOCK")).toBe(true);
		const links = await db.select().from(reservationAllocationUnits);
		expect(links).toHaveLength(2);
		expect(links.every((link) => link.releasedAt !== null)).toBe(true);
		await expectProjections(fixture);
	});
});

describe("sale unit allocation", () => {
	test("assigns units to a POS sale and decrements both projections", async () => {
		const fixture = await seed({ units: 2 });

		const sale = await posSale(fixture, 1);

		expect(sale.items[0]?.units).toHaveLength(1);
		const detail = await getSale(db, sale.id);
		expect(detail.items[0]?.units?.[0]?.serial).toBe(
			sale.items[0]?.units?.[0]?.serial ?? "",
		);

		const units = await unitRows(fixture);
		expect(units.filter((unit) => unit.status === "SOLD")).toHaveLength(1);
		const row = await inventoryRow(fixture);
		expect(row?.quantityOnHand).toBe(1);
		expect(row?.quantityReserved).toBe(0);
		await expectProjections(fixture);
	});

	test("consumes an online hold exactly once on payment", async () => {
		const fixture = await seed({ units: 1 });
		const provider = new MockPaymentProvider();
		const checkout = await createOnlineCheckout(db, {
			customerUserId: fixture.customer.userId,
			branchId: fixture.branch.id,
			items: [{ variantId: fixture.variant.id, quantity: 1 }],
			provider,
		});

		expect((await unitRows(fixture))[0]?.status).toBe("RESERVED");
		expect((await inventoryRow(fixture))?.quantityReserved).toBe(1);
		await expectProjections(fixture);

		const first = await confirmOnlinePayment(db, {
			reference: checkout.reference,
			provider,
			eventId: "evt-unit-once",
		});
		const second = await confirmOnlinePayment(db, {
			reference: checkout.reference,
			provider,
			eventId: "evt-unit-once",
		});
		expect(first.outcome).toBe("CONFIRMED");
		expect(second.outcome).toBe("ALREADY_CONFIRMED");

		expect((await unitRows(fixture))[0]?.status).toBe("SOLD");
		const row = await inventoryRow(fixture);
		expect(row?.quantityOnHand).toBe(0);
		expect(row?.quantityReserved).toBe(0);
		const links = await db.select().from(saleItemUnits);
		expect(links).toHaveLength(1);
		// Paid sale links stay active as the unit's final holder.
		expect(links[0]?.releasedAt).toBeNull();
		await expectProjections(fixture);
	});

	test("releases an online hold exactly once on expiry", async () => {
		const fixture = await seed({ units: 1 });
		const provider = new MockPaymentProvider();
		await createOnlineCheckout(db, {
			customerUserId: fixture.customer.userId,
			branchId: fixture.branch.id,
			items: [{ variantId: fixture.variant.id, quantity: 1 }],
			provider,
		});

		const now = new Date(Date.now() + 31 * 60_000);
		const first = await expireOnlineSales(db, { now });
		const second = await expireOnlineSales(db, { now });
		expect(first).toEqual({ expired: 1, skipped: 0 });
		expect(second).toEqual({ expired: 0, skipped: 0 });

		expect((await unitRows(fixture))[0]?.status).toBe("IN_STOCK");
		expect((await inventoryRow(fixture))?.quantityReserved).toBe(0);
		const links = await db.select().from(saleItemUnits);
		expect(links).toHaveLength(1);
		expect(links[0]?.releasedAt).not.toBeNull();
		await expectProjections(fixture);
	});

	test("restores the unit when an unpaid POS sale is cancelled", async () => {
		const fixture = await seed({ units: 1 });
		const sale = await createPosSale(db, {
			branchId: fixture.branch.id,
			idempotencyKey: `pos-${randomUUID()}`,
			items: [{ variantId: fixture.variant.id, quantity: 1 }],
			payments: [],
			actorUserId: fixture.staff.userId,
		});
		expect(sale.status).toBe("PENDING_PAYMENT");
		expect((await unitRows(fixture))[0]?.status).toBe("SOLD");

		const cancelled = await cancelSale(db, {
			saleId: sale.id,
			actorUserId: fixture.staff.userId,
		});
		expect(cancelled.status).toBe("CANCELLED");
		expect((await unitRows(fixture))[0]?.status).toBe("IN_STOCK");
		const links = await db.select().from(saleItemUnits);
		expect(links.every((link) => link.releasedAt !== null)).toBe(true);
		await expectProjections(fixture);

		// The freed unit can be sold by the next walk-in customer.
		await posSale(fixture, 1);
		await expectProjections(fixture);
	});

	test("converts a reservation into a sale without double-decrementing units or projections", async () => {
		const fixture = await seed({ units: 3 });
		const reservation = await createReservation(db, {
			customerUserId: fixture.customer.userId,
			branchId: fixture.branch.id,
			startAt: RESERVATION_START,
			items: [{ variantId: fixture.variant.id, quantity: 2 }],
		});
		expect((await inventoryRow(fixture))?.quantityReserved).toBe(2);

		const sale = await createPosSale(db, {
			branchId: fixture.branch.id,
			idempotencyKey: `pos-${randomUUID()}`,
			items: [{ variantId: fixture.variant.id, quantity: 2 }],
			payments: [{ method: "CASH", amountMinor: PRICE_MINOR * 2 }],
			actorUserId: fixture.staff.userId,
			reservationId: reservation.id,
		});

		const row = await inventoryRow(fixture);
		expect(row?.quantityOnHand).toBe(1);
		expect(row?.quantityReserved).toBe(0);

		const units = await unitRows(fixture);
		expect(units.filter((unit) => unit.status === "SOLD")).toHaveLength(2);
		expect(
			(await db.select().from(reservationAllocationUnits)).every(
				(link) => link.releasedAt !== null,
			),
		).toBe(true);
		const saleLinks = await db.select().from(saleItemUnits);
		expect(saleLinks).toHaveLength(2);
		expect(saleLinks.every((link) => link.releasedAt === null)).toBe(true);
		expect(sale.items[0]?.units).toHaveLength(2);
		await expectProjections(fixture);
	});
});

describe("return unit allocation", () => {
	test("restocks the same unit and never returns a damaged unit to stock", async () => {
		const fixture = await seed({ units: 2 });
		const sale = await posSale(fixture, 2);
		const [line] = sale.items;
		if (!line) {
			throw new Error("Expected a sale line");
		}
		const soldUnits = line.units ?? [];
		expect(soldUnits).toHaveLength(2);

		const request = await createReturn(db, {
			saleId: sale.id,
			reason: "Does not fit",
			actorUserId: fixture.customer.userId,
			items: [
				{
					saleItemId: line.id,
					quantity: 1,
					condition: "SELLABLE",
					restock: true,
				},
			],
		});

		const second = await createReturn(db, {
			saleId: sale.id,
			reason: "Torn",
			actorUserId: fixture.customer.userId,
			items: [
				{
					saleItemId: line.id,
					quantity: 1,
					condition: "DAMAGED",
					restock: true,
				},
			],
		});

		await approveReturn(db, {
			returnId: request.id,
			actorUserId: fixture.staff.userId,
		});
		await approveReturn(db, {
			returnId: second.id,
			actorUserId: fixture.staff.userId,
		});

		// Explicit unit ids are validated against the sale item's active links.
		const explicitUnit = soldUnits[1];
		if (!explicitUnit) {
			throw new Error("Expected a sold unit");
		}
		const receivedFirst = await receiveReturn(db, {
			returnId: request.id,
			actorUserId: fixture.staff.userId,
			items: [
				{
					returnItemId: request.items[0]?.id ?? "",
					unitIds: [explicitUnit.id],
				},
			],
		});
		const receivedSecond = await receiveReturn(db, {
			returnId: second.id,
			actorUserId: fixture.staff.userId,
		});
		expect(receivedFirst.items[0]?.units?.map((unit) => unit.serial)).toEqual([
			explicitUnit.serial,
		]);
		expect(receivedSecond.items[0]?.units).toHaveLength(1);

		const after = await unitRows(fixture);
		expect(after.find((unit) => unit.id === explicitUnit.id)?.status).toBe(
			"IN_STOCK",
		);
		const damaged = after.find((unit) => unit.id !== explicitUnit.id);
		expect(damaged?.status).toBe("DAMAGED");

		const row = await inventoryRow(fixture);
		expect(row?.quantityOnHand).toBe(1);
		expect(row?.quantityReserved).toBe(0);
		const links = await db.select().from(saleItemUnits);
		expect(links.every((link) => link.releasedAt !== null)).toBe(true);
		await expectProjections(fixture);

		// The damaged unit can never be sold; the restocked unit can.
		await expect(posSale(fixture, 2)).rejects.toMatchObject({
			code: "CONFLICT",
		});
		const resale = await posSale(fixture, 1);
		expect(resale.items[0]?.units?.[0]?.id).toBe(explicitUnit.id);
		await expectProjections(fixture);
	});
});

describe("transfer unit allocation", () => {
	test("transfers the same unit twice by releasing the first link", async () => {
		const fixture = await seed({ units: 1 });
		const unit = one(fixture.units);

		const first = await createTransfer(db, {
			fromBranchId: fixture.branch.id,
			toBranchId: fixture.otherBranch.id,
			items: [
				{ variantId: fixture.variant.id, quantity: 1, unitIds: [unit.id] },
			],
			requestedBy: fixture.staff.userId,
		});
		await dispatchTransfer(db, {
			transferId: first.id,
			actorUserId: fixture.staff.userId,
		});
		expect((await unitRows(fixture))[0]?.status).toBe("IN_TRANSFER");
		await expectProjections(fixture);

		await receiveTransfer(db, {
			transferId: first.id,
			actorUserId: fixture.otherStaff.userId,
		});
		expect((await unitRows(fixture))[0]?.branchId).toBe(fixture.otherBranch.id);
		expect((await unitRows(fixture))[0]?.status).toBe("IN_STOCK");
		await expectProjections(fixture);
		await expectProjections(fixture, fixture.otherBranch.id);

		const second = await createTransfer(db, {
			fromBranchId: fixture.otherBranch.id,
			toBranchId: fixture.branch.id,
			items: [
				{ variantId: fixture.variant.id, quantity: 1, unitIds: [unit.id] },
			],
			requestedBy: fixture.otherStaff.userId,
		});
		await dispatchTransfer(db, {
			transferId: second.id,
			actorUserId: fixture.otherStaff.userId,
		});
		await receiveTransfer(db, {
			transferId: second.id,
			actorUserId: fixture.staff.userId,
		});

		const [row] = await unitRows(fixture);
		expect(row).toMatchObject({
			branchId: fixture.branch.id,
			status: "IN_STOCK",
		});
		const links = await db.select().from(stockTransferItemUnits);
		expect(links).toHaveLength(2);
		expect(links.every((link) => link.releasedAt !== null)).toBe(true);
		await expectProjections(fixture);
	});
});
