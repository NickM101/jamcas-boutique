import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import {
	categories,
	products,
	productVariants,
} from "@jamcas-boutique/db/schema/catalogue";
import {
	inventory,
	stockMovements,
} from "@jamcas-boutique/db/schema/inventory";
import { and, eq } from "drizzle-orm";

import { adjustStock } from "./services/inventory";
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

async function seedInventory() {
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
	const variant = one(
		await db
			.insert(productVariants)
			.values({
				productId: product.id,
				sku: "JB-DR-001-M-EMR",
				size: "M",
				colour: "Emerald",
			})
			.returning(),
	);

	await db.insert(inventory).values([
		{
			variantId: variant.id,
			branchId: branchA.id,
			quantityOnHand: 10,
			quantityReserved: 2,
		},
		{
			variantId: variant.id,
			branchId: branchB.id,
			quantityOnHand: 5,
			quantityReserved: 0,
		},
	]);

	const owner = await createStaff(db, { role: "OWNER", branchId: null });
	const inventoryA = await createStaff(db, {
		role: "INVENTORY",
		branchId: branchA.id,
	});
	const salesA = await createStaff(db, { role: "SALES", branchId: branchA.id });

	return {
		branchA,
		branchB,
		variant,
		owner,
		inventoryA,
		salesA,
	};
}

async function onHand(variantId: string, branchId: string) {
	const [row] = await db
		.select({ quantityOnHand: inventory.quantityOnHand })
		.from(inventory)
		.where(
			and(eq(inventory.variantId, variantId), eq(inventory.branchId, branchId)),
		);
	return row?.quantityOnHand;
}

async function movements(variantId: string, branchId: string) {
	return await db
		.select()
		.from(stockMovements)
		.where(
			and(
				eq(stockMovements.variantId, variantId),
				eq(stockMovements.branchId, branchId),
			),
		)
		.orderBy(stockMovements.createdAt);
}

describe("inventory authorization", () => {
	test("SALES cannot adjust stock", async () => {
		const fixture = await seedInventory();
		const caller = createCaller(db, fixture.salesA.session);

		await expect(
			caller.inventory.adjust({
				variantId: fixture.variant.id,
				branchId: fixture.branchA.id,
				quantityDelta: 1,
				reasonCode: "CYCLE_COUNT",
			}),
		).rejects.toMatchObject({ code: "FORBIDDEN" });
	});

	test("INVENTORY at branch A cannot adjust branch B", async () => {
		const fixture = await seedInventory();
		const caller = createCaller(db, fixture.inventoryA.session);

		await expect(
			caller.inventory.adjust({
				variantId: fixture.variant.id,
				branchId: fixture.branchB.id,
				quantityDelta: 1,
				reasonCode: "CYCLE_COUNT",
			}),
		).rejects.toMatchObject({ code: "FORBIDDEN" });
	});

	test("OWNER can adjust any branch", async () => {
		const fixture = await seedInventory();
		const caller = createCaller(db, fixture.owner.session);

		const result = await caller.inventory.adjust({
			variantId: fixture.variant.id,
			branchId: fixture.branchB.id,
			quantityDelta: 3,
			reasonCode: "CYCLE_COUNT",
			note: "Found in stockroom",
		});

		expect(result.quantityOnHand).toBe(8);
		const [movement] = await movements(fixture.variant.id, fixture.branchB.id);
		expect(movement).toMatchObject({
			movementType: "ADJUSTMENT",
			quantityDelta: 3,
			reasonCode: "CYCLE_COUNT",
			note: "Found in stockroom",
			actorUserId: fixture.owner.userId,
		});
	});
});

describe("inventory adjustments", () => {
	test("rejects a negative result and leaves stock untouched", async () => {
		const fixture = await seedInventory();
		const caller = createCaller(db, fixture.owner.session);

		await expect(
			caller.inventory.adjust({
				variantId: fixture.variant.id,
				branchId: fixture.branchA.id,
				quantityDelta: -11,
				reasonCode: "DAMAGED",
			}),
		).rejects.toMatchObject({ code: "BAD_REQUEST" });

		expect(await onHand(fixture.variant.id, fixture.branchA.id)).toBe(10);
		expect(
			await movements(fixture.variant.id, fixture.branchA.id),
		).toHaveLength(0);
	});

	test("rejects a result below the reserved quantity", async () => {
		const fixture = await seedInventory();
		const caller = createCaller(db, fixture.owner.session);

		await expect(
			caller.inventory.adjust({
				variantId: fixture.variant.id,
				branchId: fixture.branchA.id,
				quantityDelta: -9,
				reasonCode: "DAMAGED",
			}),
		).rejects.toMatchObject({ code: "BAD_REQUEST" });

		expect(await onHand(fixture.variant.id, fixture.branchA.id)).toBe(10);
	});

	test("serialises concurrent adjustments with the row lock", async () => {
		const fixture = await seedInventory();

		await Promise.all([
			adjustStock(db, {
				variantId: fixture.variant.id,
				branchId: fixture.branchA.id,
				quantityDelta: 10,
				reasonCode: "RECOUNT",
				actorUserId: fixture.owner.userId,
			}),
			adjustStock(db, {
				variantId: fixture.variant.id,
				branchId: fixture.branchA.id,
				quantityDelta: 10,
				reasonCode: "RECOUNT",
				actorUserId: fixture.owner.userId,
			}),
		]);

		expect(await onHand(fixture.variant.id, fixture.branchA.id)).toBe(30);
		expect(
			await movements(fixture.variant.id, fixture.branchA.id),
		).toHaveLength(2);
	});

	test("receive adds stock and records a RECEIPT movement with the external reference", async () => {
		const fixture = await seedInventory();
		const caller = createCaller(db, fixture.owner.session);

		const result = await caller.inventory.receive({
			variantId: fixture.variant.id,
			branchId: fixture.branchA.id,
			quantity: 5,
			reference: "GRN-2026-001",
			note: "Supplier delivery",
		});

		expect(result.quantityOnHand).toBe(15);
		const [movement] = await movements(fixture.variant.id, fixture.branchA.id);
		expect(movement).toMatchObject({
			movementType: "RECEIPT",
			quantityDelta: 5,
			referenceType: "EXTERNAL_RECEIPT",
			referenceId: "GRN-2026-001",
			actorUserId: fixture.owner.userId,
			note: "Supplier delivery",
		});
	});
});

describe("inventory reads", () => {
	test("listByBranch returns variant and product details for a permitted branch", async () => {
		const fixture = await seedInventory();
		const caller = createCaller(db, fixture.inventoryA.session);

		const rows = await caller.inventory.listByBranch({
			branchId: fixture.branchA.id,
		});

		expect(rows).toHaveLength(1);
		expect(rows[0]).toMatchObject({
			branchId: fixture.branchA.id,
			sku: "JB-DR-001-M-EMR",
			productName: "Aurora Maxi Dress",
			quantityOnHand: 10,
			quantityReserved: 2,
			available: 8,
		});

		await expect(
			caller.inventory.listByBranch({ branchId: fixture.branchB.id }),
		).rejects.toMatchObject({ code: "FORBIDDEN" });
	});

	test("public availability reports on hand minus reserved", async () => {
		const fixture = await seedInventory();
		const caller = createCaller(db);

		const result = await caller.inventory.availability({
			variantId: fixture.variant.id,
			branchId: fixture.branchA.id,
		});

		expect(result).toEqual({
			variantId: fixture.variant.id,
			branchId: fixture.branchA.id,
			onHand: 10,
			reserved: 2,
			available: 8,
		});
	});

	test("availability rejects an unknown branch", async () => {
		const fixture = await seedInventory();
		const caller = createCaller(db);

		await expect(
			caller.inventory.availability({
				variantId: fixture.variant.id,
				branchId: "00000000-0000-4000-8000-000000000000",
			}),
		).rejects.toMatchObject({ code: "NOT_FOUND" });
	});
});
