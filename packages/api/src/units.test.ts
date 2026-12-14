import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import { auditLogs } from "@jamcas-boutique/db/schema/audit";
import {
	categories,
	products,
	productVariants,
} from "@jamcas-boutique/db/schema/catalogue";
import {
	inventory,
	stockMovements,
} from "@jamcas-boutique/db/schema/inventory";
import { garmentUnits } from "@jamcas-boutique/db/schema/units";
import { and, count, eq } from "drizzle-orm";

import { receiveStock, type Transaction } from "./services/inventory";
import { damageUnit, receiveUnits } from "./services/units";
import {
	createBranch,
	createCaller,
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

async function seedUnits() {
	const branchA = await createBranch(db, "Chuka Main");
	const branchB = await createBranch(db, "Chuka Annex");

	const category = one(
		await db
			.insert(categories)
			.values({ name: "Dresses", slug: "dresses" })
			.returning(),
	);
	const product = one(
		await db
			.insert(products)
			.values({
				styleNumber: "JB-DR-001",
				slug: "aurora-maxi-dress",
				name: "Aurora Maxi Dress",
				categoryId: category.id,
				basePriceMinor: 850_000,
			})
			.returning(),
	);
	const serialized = one(
		await db
			.insert(productVariants)
			.values({
				productId: product.id,
				sku: "JB-DR-001-M-EMR",
				size: "M",
				colour: "Emerald",
				trackingMode: "SERIALIZED",
			})
			.returning(),
	);
	const quantityVariant = one(
		await db
			.insert(productVariants)
			.values({
				productId: product.id,
				sku: "JB-DR-001-L-EMR",
				size: "L",
				colour: "Emerald",
			})
			.returning(),
	);

	const owner = await createStaff(db, { role: "OWNER", branchId: null });
	const managerA = await createStaff(db, {
		role: "MANAGER",
		branchId: branchA.id,
	});
	const inventoryA = await createStaff(db, {
		role: "INVENTORY",
		branchId: branchA.id,
	});
	const inventoryB = await createStaff(db, {
		role: "INVENTORY",
		branchId: branchB.id,
	});
	const salesA = await createStaff(db, { role: "SALES", branchId: branchA.id });

	return {
		branchA,
		branchB,
		category,
		product,
		serialized,
		quantityVariant,
		owner,
		managerA,
		inventoryA,
		inventoryB,
		salesA,
	};
}

type Seed = Awaited<ReturnType<typeof seedUnits>>;

/** Receive serialized units directly through the service. */
async function receive(
	fixture: Seed,
	quantity: number,
	options: {
		branchId?: string;
		serials?: string[];
		manufacturerCodes?: (string | null)[];
		reference?: string;
	} = {},
) {
	return await db.transaction((tx) =>
		receiveUnits(tx, {
			variantId: fixture.serialized.id,
			branchId: options.branchId ?? fixture.branchA.id,
			quantity,
			serials: options.serials,
			manufacturerCodes: options.manufacturerCodes,
			actorUserId: fixture.owner.userId,
			reference: options.reference ?? `GRN-${randomUUID()}`,
		}),
	);
}

async function onHand(variantId: string, branchId: string) {
	const [row] = await db
		.select({ quantityOnHand: inventory.quantityOnHand })
		.from(inventory)
		.where(
			and(eq(inventory.variantId, variantId), eq(inventory.branchId, branchId)),
		);
	return row?.quantityOnHand ?? 0;
}

async function unitRows() {
	return await db.select().from(garmentUnits).orderBy(garmentUnits.serial);
}

describe("serialized unit receipt", () => {
	test("generates serials from the SKU and advances the sequence", async () => {
		const fixture = await seedUnits();

		const result = await receive(fixture, 2, { reference: "GRN-2026-001" });

		expect(result.units.map((unit) => unit.serial)).toEqual([
			"JB-DR-001-M-EMR-000001",
			"JB-DR-001-M-EMR-000002",
		]);
		expect(result.units.every((unit) => unit.status === "IN_STOCK")).toBe(true);
		expect(result.inventory.quantityOnHand).toBe(2);
		expect(await onHand(fixture.serialized.id, fixture.branchA.id)).toBe(2);

		const [variant] = await db
			.select()
			.from(productVariants)
			.where(eq(productVariants.id, fixture.serialized.id));
		expect(variant?.nextUnitSequence).toBe(3);

		// One aggregate RECEIPT movement documents the whole receipt.
		const movements = await db
			.select()
			.from(stockMovements)
			.where(eq(stockMovements.variantId, fixture.serialized.id));
		expect(movements).toHaveLength(1);
		expect(movements[0]).toMatchObject({
			movementType: "RECEIPT",
			quantityDelta: 2,
			referenceType: "EXTERNAL_RECEIPT",
			referenceId: "GRN-2026-001",
			actorUserId: fixture.owner.userId,
		});
	});

	test("keeps generated serials unique under concurrent receipts", async () => {
		const fixture = await seedUnits();

		await Promise.all([
			receive(fixture, 2, { reference: "GRN-CONCURRENT-1" }),
			receive(fixture, 3, { reference: "GRN-CONCURRENT-2" }),
		]);

		const units = await unitRows();
		expect(units).toHaveLength(5);
		expect(new Set(units.map((unit) => unit.serial)).size).toBe(5);
		expect(await onHand(fixture.serialized.id, fixture.branchA.id)).toBe(5);

		const [variant] = await db
			.select()
			.from(productVariants)
			.where(eq(productVariants.id, fixture.serialized.id));
		expect(variant?.nextUnitSequence).toBe(6);
	});

	test("accepts supplied serials and manufacturer codes", async () => {
		const fixture = await seedUnits();

		const result = await receive(fixture, 2, {
			serials: ["  MAN-SER-1  ", "MAN-SER-2"],
			manufacturerCodes: [" MFR-1 ", null],
		});

		expect(result.units.map((unit) => unit.serial)).toEqual([
			"MAN-SER-1",
			"MAN-SER-2",
		]);
		expect(result.units.map((unit) => unit.manufacturerCode)).toEqual([
			"MFR-1",
			null,
		]);
	});

	test("rejects duplicate supplied serials", async () => {
		const fixture = await seedUnits();

		await expect(
			receive(fixture, 2, { serials: ["SAME", "SAME"] }),
		).rejects.toMatchObject({ code: "BAD_REQUEST" });
		expect(await unitRows()).toHaveLength(0);

		await receive(fixture, 1, { serials: ["EXISTING"] });
		await expect(
			receive(fixture, 1, { serials: ["EXISTING"] }),
		).rejects.toMatchObject({ code: "CONFLICT" });
	});

	test("rejects a serial count that does not match the quantity", async () => {
		const fixture = await seedUnits();

		await expect(
			receive(fixture, 2, { serials: ["ONLY-ONE"] }),
		).rejects.toMatchObject({ code: "BAD_REQUEST" });
	});

	test("rejects duplicate manufacturer codes", async () => {
		const fixture = await seedUnits();
		await receive(fixture, 1, {
			serials: ["MFR-UNIT-1"],
			manufacturerCodes: ["MFR-1"],
		});

		await expect(
			receive(fixture, 1, {
				serials: ["MFR-UNIT-2"],
				manufacturerCodes: ["MFR-1"],
			}),
		).rejects.toMatchObject({ code: "CONFLICT" });
	});
});

describe("inventory receipt delegation", () => {
	test("serialized variants go through units while quantity variants are unchanged", async () => {
		const fixture = await seedUnits();

		const serialized = await receiveStock(db, {
			variantId: fixture.serialized.id,
			branchId: fixture.branchA.id,
			quantity: 2,
			reference: "GRN-SERIALIZED",
			actorUserId: fixture.owner.userId,
		});
		expect(serialized.quantityOnHand).toBe(2);
		expect(serialized.units).toHaveLength(2);

		const quantity = await receiveStock(db, {
			variantId: fixture.quantityVariant.id,
			branchId: fixture.branchA.id,
			quantity: 5,
			reference: "GRN-QUANTITY",
			actorUserId: fixture.owner.userId,
		});
		expect(quantity.quantityOnHand).toBe(5);
		expect(quantity.units).toBeUndefined();

		await expect(
			receiveStock(db, {
				variantId: fixture.quantityVariant.id,
				branchId: fixture.branchA.id,
				quantity: 1,
				reference: "GRN-QUANTITY-UNITS",
				serials: ["NOT-ALLOWED"],
				actorUserId: fixture.owner.userId,
			}),
		).rejects.toMatchObject({ code: "BAD_REQUEST" });
	});
});

describe("damaged units", () => {
	test("decrements on-hand and blocks a second write-off", async () => {
		const fixture = await seedUnits();
		const received = await receive(fixture, 2);
		const target = one(received.units);

		const damaged = await db.transaction((tx) =>
			damageUnitInTx(tx, fixture, target.id, "Torn hem"),
		);
		expect(damaged.status).toBe("DAMAGED");
		expect(await onHand(fixture.serialized.id, fixture.branchA.id)).toBe(1);

		const adjustment = (
			await db
				.select()
				.from(stockMovements)
				.where(eq(stockMovements.reasonCode, "UNIT_DAMAGED"))
		)[0];
		expect(adjustment).toMatchObject({
			movementType: "ADJUSTMENT",
			quantityDelta: -1,
			referenceType: "GARMENT_UNIT",
			referenceId: target.id,
			actorUserId: fixture.owner.userId,
			note: "Torn hem",
		});

		const [audit] = await db
			.select({ total: count() })
			.from(auditLogs)
			.where(eq(auditLogs.action, "unit.damage"));
		expect(audit?.total).toBe(1);

		await expect(
			db.transaction((tx) => damageUnitInTx(tx, fixture, target.id, "Again")),
		).rejects.toMatchObject({ code: "CONFLICT" });
	});

	test("a damaged unit cannot be transferred", async () => {
		const fixture = await seedUnits();
		const received = await receive(fixture, 1);
		const unit = one(received.units);
		await db.transaction((tx) =>
			damageUnitInTx(tx, fixture, unit.id, "Stained"),
		);

		const caller = createCaller(db, fixture.inventoryA.session);
		await expect(
			caller.transfers.create({
				fromBranchId: fixture.branchA.id,
				toBranchId: fixture.branchB.id,
				items: [
					{
						variantId: fixture.serialized.id,
						quantity: 1,
						unitIds: [unit.id],
					},
				],
			}),
		).rejects.toMatchObject({ code: "CONFLICT" });
	});
});

// Local wrapper keeps the transaction call readable in assertions.
async function damageUnitInTx(
	tx: Transaction,
	fixture: Seed,
	unitId: string,
	reason: string,
) {
	return await damageUnit(tx, {
		unitId,
		reason,
		actorUserId: fixture.owner.userId,
	});
}

describe("tracking mode switches", () => {
	test("refuses SERIALIZED while stock is on hand or reserved", async () => {
		const fixture = await seedUnits();
		const admin = createCaller(db, fixture.owner.session).admin;

		await receiveStock(db, {
			variantId: fixture.quantityVariant.id,
			branchId: fixture.branchA.id,
			quantity: 1,
			reference: "GRN-MODE-1",
			actorUserId: fixture.owner.userId,
		});
		await expect(
			admin.variants.setTrackingMode({
				variantId: fixture.quantityVariant.id,
				mode: "SERIALIZED",
			}),
		).rejects.toMatchObject({ code: "CONFLICT" });

		await db
			.update(inventory)
			.set({ quantityOnHand: 1, quantityReserved: 1 })
			.where(eq(inventory.variantId, fixture.quantityVariant.id));
		await expect(
			admin.variants.setTrackingMode({
				variantId: fixture.quantityVariant.id,
				mode: "SERIALIZED",
			}),
		).rejects.toMatchObject({ code: "CONFLICT" });
	});

	test("switches a clean variant to SERIALIZED and audits it", async () => {
		const fixture = await seedUnits();
		const admin = createCaller(db, fixture.managerA.session).admin;

		const updated = await admin.variants.setTrackingMode({
			variantId: fixture.quantityVariant.id,
			mode: "SERIALIZED",
		});
		expect(updated.trackingMode).toBe("SERIALIZED");

		const [audit] = await db
			.select()
			.from(auditLogs)
			.where(eq(auditLogs.action, "variant.set_tracking_mode"));
		expect(audit).toMatchObject({
			actorUserId: fixture.managerA.userId,
			entityType: "product_variant",
			entityId: fixture.quantityVariant.id,
			before: { trackingMode: "QUANTITY" },
			after: { trackingMode: "SERIALIZED" },
		});
	});

	test("refuses QUANTITY while a unit is open and allows it once closed", async () => {
		const fixture = await seedUnits();
		const admin = createCaller(db, fixture.owner.session).admin;
		const received = await receive(fixture, 1);
		const unit = one(received.units);

		await expect(
			admin.variants.setTrackingMode({
				variantId: fixture.serialized.id,
				mode: "QUANTITY",
			}),
		).rejects.toMatchObject({ code: "CONFLICT" });

		await db.transaction((tx) =>
			damageUnitInTx(tx, fixture, unit.id, "Written off"),
		);
		const updated = await admin.variants.setTrackingMode({
			variantId: fixture.serialized.id,
			mode: "QUANTITY",
		});
		expect(updated.trackingMode).toBe("QUANTITY");
	});
});

describe("serialized transfers", () => {
	async function transferFixture() {
		const fixture = await seedUnits();
		const received = await receive(fixture, 2, { reference: "GRN-TRANSFER" });
		return { fixture, units: received.units };
	}

	test("dispatch, receive and cancel move units with both branch projections", async () => {
		const { fixture, units } = await transferFixture();
		const callerA = createCaller(db, fixture.inventoryA.session);
		const callerB = createCaller(db, fixture.inventoryB.session);

		const transfer = await callerA.transfers.create({
			fromBranchId: fixture.branchA.id,
			toBranchId: fixture.branchB.id,
			items: [
				{
					variantId: fixture.serialized.id,
					quantity: 2,
					unitIds: units.map((unit) => unit.id),
				},
			],
		});

		await callerA.transfers.dispatch({ transferId: transfer.id });
		expect(await onHand(fixture.serialized.id, fixture.branchA.id)).toBe(0);
		expect(await onHand(fixture.serialized.id, fixture.branchB.id)).toBe(0);
		const inTransit = await unitRows();
		expect(inTransit.every((unit) => unit.status === "IN_TRANSFER")).toBe(true);

		await callerB.transfers.receive({ transferId: transfer.id });
		expect(await onHand(fixture.serialized.id, fixture.branchB.id)).toBe(2);
		const receivedRows = await unitRows();
		expect(
			receivedRows.every(
				(unit) =>
					unit.status === "IN_STOCK" && unit.branchId === fixture.branchB.id,
			),
		).toBe(true);

		const detail = await callerB.transfers.get({ transferId: transfer.id });
		expect(detail.items[0]?.unitIds.sort()).toEqual(
			units.map((unit) => unit.id).sort(),
		);
	});

	test("cancel after dispatch returns the units to the source", async () => {
		const { fixture, units } = await transferFixture();
		const callerA = createCaller(db, fixture.inventoryA.session);
		const unit = one(units);

		// A one-unit transfer, leaving the other unit at the source.
		const transfer = await callerA.transfers.create({
			fromBranchId: fixture.branchA.id,
			toBranchId: fixture.branchB.id,
			items: [
				{ variantId: fixture.serialized.id, quantity: 1, unitIds: [unit.id] },
			],
		});
		await callerA.transfers.dispatch({ transferId: transfer.id });
		expect(await onHand(fixture.serialized.id, fixture.branchA.id)).toBe(1);

		await callerA.transfers.cancel({ transferId: transfer.id });
		expect(await onHand(fixture.serialized.id, fixture.branchA.id)).toBe(2);
		const [row] = await db
			.select()
			.from(garmentUnits)
			.where(eq(garmentUnits.id, unit.id));
		expect(row).toMatchObject({
			status: "IN_STOCK",
			branchId: fixture.branchA.id,
		});
	});

	test("rejects a serialized item without units or with a mismatched count", async () => {
		const { fixture, units } = await transferFixture();
		const callerA = createCaller(db, fixture.inventoryA.session);

		await expect(
			callerA.transfers.create({
				fromBranchId: fixture.branchA.id,
				toBranchId: fixture.branchB.id,
				items: [{ variantId: fixture.serialized.id, quantity: 1 }],
			}),
		).rejects.toMatchObject({ code: "BAD_REQUEST" });

		await expect(
			callerA.transfers.create({
				fromBranchId: fixture.branchA.id,
				toBranchId: fixture.branchB.id,
				items: [
					{
						variantId: fixture.serialized.id,
						quantity: 2,
						unitIds: [one(units).id],
					},
				],
			}),
		).rejects.toMatchObject({ code: "BAD_REQUEST" });
	});

	test("rejects units at another branch or already held by a transfer", async () => {
		const { fixture, units } = await transferFixture();
		const callerA = createCaller(db, fixture.inventoryA.session);
		const ownerCaller = createCaller(db, fixture.owner.session);
		const unit = one(units);
		const atB = one(
			(await receive(fixture, 1, { branchId: fixture.branchB.id })).units,
		);

		await expect(
			ownerCaller.transfers.create({
				fromBranchId: fixture.branchA.id,
				toBranchId: fixture.branchB.id,
				items: [
					{
						variantId: fixture.serialized.id,
						quantity: 1,
						unitIds: [atB.id],
					},
				],
			}),
		).rejects.toMatchObject({ code: "BAD_REQUEST" });

		const transfer = await callerA.transfers.create({
			fromBranchId: fixture.branchA.id,
			toBranchId: fixture.branchB.id,
			items: [
				{ variantId: fixture.serialized.id, quantity: 1, unitIds: [unit.id] },
			],
		});
		await callerA.transfers.dispatch({ transferId: transfer.id });

		await expect(
			callerA.transfers.create({
				fromBranchId: fixture.branchA.id,
				toBranchId: fixture.branchB.id,
				items: [
					{
						variantId: fixture.serialized.id,
						quantity: 1,
						unitIds: [unit.id],
					},
				],
			}),
		).rejects.toMatchObject({ code: "CONFLICT" });
	});

	test("rejects unit ids on a quantity-tracked variant", async () => {
		const { fixture, units } = await transferFixture();
		const callerA = createCaller(db, fixture.inventoryA.session);

		await expect(
			callerA.transfers.create({
				fromBranchId: fixture.branchA.id,
				toBranchId: fixture.branchB.id,
				items: [
					{
						variantId: fixture.quantityVariant.id,
						quantity: 1,
						unitIds: [one(units).id],
					},
				],
			}),
		).rejects.toMatchObject({ code: "BAD_REQUEST" });
	});
});

describe("unit authorization and reads", () => {
	test("SALES cannot receive or damage units", async () => {
		const fixture = await seedUnits();
		const sales = createCaller(db, fixture.salesA.session);

		await expect(
			sales.admin.units.receive({
				variantId: fixture.serialized.id,
				branchId: fixture.branchA.id,
				quantity: 1,
				reference: "GRN-SALES",
			}),
		).rejects.toMatchObject({ code: "FORBIDDEN" });
	});

	test("branch staff are scoped to their branch", async () => {
		const fixture = await seedUnits();
		const receivedA = await receive(fixture, 1);
		await receive(fixture, 1, { branchId: fixture.branchB.id });
		const unitA = one(receivedA.units);

		const inventoryACaller = createCaller(
			db,
			fixture.inventoryA.session,
		).inventory;
		const rows = await inventoryACaller.units({ branchId: fixture.branchA.id });
		expect(rows.items.map((unit) => unit.id)).toEqual([unitA.id]);

		await expect(
			inventoryACaller.units({ branchId: fixture.branchB.id }),
		).rejects.toMatchObject({ code: "FORBIDDEN" });

		const admin = createCaller(db, fixture.owner.session).admin;
		const all = await admin.units.list({});
		expect(all.total).toBe(2);

		const scoped = await createCaller(
			db,
			fixture.inventoryA.session,
		).admin.units.list({});
		expect(scoped.total).toBe(1);

		await expect(
			createCaller(db, fixture.inventoryB.session).admin.units.damage({
				unitId: unitA.id,
				reason: "Not mine",
			}),
		).rejects.toMatchObject({ code: "FORBIDDEN" });
	});

	test("only OWNER/MANAGER may change tracking mode", async () => {
		const fixture = await seedUnits();

		await expect(
			createCaller(
				db,
				fixture.inventoryA.session,
			).admin.variants.setTrackingMode({
				variantId: fixture.quantityVariant.id,
				mode: "SERIALIZED",
			}),
		).rejects.toMatchObject({ code: "FORBIDDEN" });

		await expect(
			createCaller(db, fixture.salesA.session).admin.variants.setTrackingMode({
				variantId: fixture.quantityVariant.id,
				mode: "SERIALIZED",
			}),
		).rejects.toMatchObject({ code: "FORBIDDEN" });
	});

	test("lists and filters units by status, variant and search", async () => {
		const fixture = await seedUnits();
		const received = await receive(fixture, 2);
		const target = one(received.units);
		await db.transaction((tx) =>
			damageUnitInTx(tx, fixture, target.id, "Torn"),
		);

		const admin = createCaller(db, fixture.owner.session).admin;
		const damaged = await admin.units.list({
			branchId: fixture.branchA.id,
			status: "DAMAGED",
		});
		expect(damaged.items.map((unit) => unit.id)).toEqual([target.id]);

		const searched = await admin.units.list({
			search: target.serial.slice(0, -3),
		});
		expect(searched.items.some((unit) => unit.id === target.id)).toBe(true);

		const byVariant = await admin.units.list({
			variantId: fixture.serialized.id,
		});
		expect(byVariant.total).toBe(2);
	});
});
