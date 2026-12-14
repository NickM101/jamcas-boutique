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

async function seedTransfers() {
	const branchA = await createBranch(db, "Chuka Main");
	const branchB = await createBranch(db, "Chuka Annex");
	const branchC = await createBranch(db, "Chuka Store Three");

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
			quantityOnHand: 0,
			quantityReserved: 0,
		},
	]);

	const owner = await createStaff(db, { role: "OWNER", branchId: null });
	const inventoryA = await createStaff(db, {
		role: "INVENTORY",
		branchId: branchA.id,
	});
	const inventoryB = await createStaff(db, {
		role: "INVENTORY",
		branchId: branchB.id,
	});
	const inventoryC = await createStaff(db, {
		role: "INVENTORY",
		branchId: branchC.id,
	});

	return {
		branchA,
		branchB,
		branchC,
		variant,
		owner,
		inventoryA,
		inventoryB,
		inventoryC,
	};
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

async function transferMovements(transferId: string) {
	return await db
		.select()
		.from(stockMovements)
		.where(eq(stockMovements.referenceId, transferId))
		.orderBy(stockMovements.createdAt);
}

describe("stock transfer lifecycle", () => {
	test("create stores a PENDING transfer with its items", async () => {
		const fixture = await seedTransfers();
		const caller = createCaller(db, fixture.inventoryA.session);

		const transfer = await caller.transfers.create({
			fromBranchId: fixture.branchA.id,
			toBranchId: fixture.branchB.id,
			items: [{ variantId: fixture.variant.id, quantity: 3 }],
		});

		expect(transfer.status).toBe("PENDING");
		expect(transfer.reference).toMatch(/^TRF-\d{8}-[A-Z0-9]{8}$/);
		expect(transfer.items).toHaveLength(1);
		expect(transfer.items[0]).toMatchObject({
			variantId: fixture.variant.id,
			quantity: 3,
		});
		// Nothing moves until dispatch.
		expect(await onHand(fixture.variant.id, fixture.branchA.id)).toBe(10);
		expect(await transferMovements(transfer.id)).toHaveLength(0);
	});

	test("dispatch reduces source, receive increases destination", async () => {
		const fixture = await seedTransfers();
		const callerA = createCaller(db, fixture.inventoryA.session);
		const callerB = createCaller(db, fixture.inventoryB.session);

		const transfer = await callerA.transfers.create({
			fromBranchId: fixture.branchA.id,
			toBranchId: fixture.branchB.id,
			items: [{ variantId: fixture.variant.id, quantity: 3 }],
		});

		const dispatched = await callerA.transfers.dispatch({
			transferId: transfer.id,
		});
		expect(dispatched.status).toBe("DISPATCHED");
		expect(dispatched.dispatchedAt).not.toBeNull();
		expect(await onHand(fixture.variant.id, fixture.branchA.id)).toBe(7);
		expect(await onHand(fixture.variant.id, fixture.branchB.id)).toBe(0);

		const [outMovement] = await transferMovements(transfer.id);
		expect(outMovement).toMatchObject({
			movementType: "TRANSFER_OUT",
			quantityDelta: -3,
			branchId: fixture.branchA.id,
			actorUserId: fixture.inventoryA.userId,
		});

		const received = await callerB.transfers.receive({
			transferId: transfer.id,
		});
		expect(received.status).toBe("RECEIVED");
		expect(received.receivedAt).not.toBeNull();
		expect(await onHand(fixture.variant.id, fixture.branchB.id)).toBe(3);

		const movements = await transferMovements(transfer.id);
		expect(movements).toHaveLength(2);
		expect(movements[1]).toMatchObject({
			movementType: "TRANSFER_IN",
			quantityDelta: 3,
			branchId: fixture.branchB.id,
			actorUserId: fixture.inventoryB.userId,
		});
	});

	test("rejects a second receipt", async () => {
		const fixture = await seedTransfers();
		const callerA = createCaller(db, fixture.inventoryA.session);
		const callerB = createCaller(db, fixture.inventoryB.session);

		const transfer = await callerA.transfers.create({
			fromBranchId: fixture.branchA.id,
			toBranchId: fixture.branchB.id,
			items: [{ variantId: fixture.variant.id, quantity: 2 }],
		});
		await callerA.transfers.dispatch({ transferId: transfer.id });
		await callerB.transfers.receive({ transferId: transfer.id });

		await expect(
			callerB.transfers.receive({ transferId: transfer.id }),
		).rejects.toMatchObject({ code: "CONFLICT" });

		expect(await onHand(fixture.variant.id, fixture.branchB.id)).toBe(2);
		const inbound = (await transferMovements(transfer.id)).filter(
			(movement) => movement.movementType === "TRANSFER_IN",
		);
		expect(inbound).toHaveLength(1);
	});

	test("cancel after dispatch restores source stock", async () => {
		const fixture = await seedTransfers();
		const callerA = createCaller(db, fixture.inventoryA.session);

		const transfer = await callerA.transfers.create({
			fromBranchId: fixture.branchA.id,
			toBranchId: fixture.branchB.id,
			items: [{ variantId: fixture.variant.id, quantity: 4 }],
		});
		await callerA.transfers.dispatch({ transferId: transfer.id });
		expect(await onHand(fixture.variant.id, fixture.branchA.id)).toBe(6);

		const cancelled = await callerA.transfers.cancel({
			transferId: transfer.id,
		});
		expect(cancelled.status).toBe("CANCELLED");
		expect(cancelled.cancelledAt).not.toBeNull();
		expect(await onHand(fixture.variant.id, fixture.branchA.id)).toBe(10);

		const movements = await transferMovements(transfer.id);
		expect(movements.map((movement) => movement.quantityDelta)).toEqual([
			-4, 4,
		]);
		expect(movements.map((movement) => movement.movementType)).toEqual([
			"TRANSFER_OUT",
			"TRANSFER_IN",
		]);
	});

	test("cancel after receipt is rejected", async () => {
		const fixture = await seedTransfers();
		const callerA = createCaller(db, fixture.inventoryA.session);
		const callerB = createCaller(db, fixture.inventoryB.session);

		const transfer = await callerA.transfers.create({
			fromBranchId: fixture.branchA.id,
			toBranchId: fixture.branchB.id,
			items: [{ variantId: fixture.variant.id, quantity: 1 }],
		});
		await callerA.transfers.dispatch({ transferId: transfer.id });
		await callerB.transfers.receive({ transferId: transfer.id });

		await expect(
			callerA.transfers.cancel({ transferId: transfer.id }),
		).rejects.toMatchObject({ code: "CONFLICT" });
	});

	test("dispatch rejects insufficient available stock", async () => {
		const fixture = await seedTransfers();
		const callerA = createCaller(db, fixture.inventoryA.session);

		// Available at A is 10 - 2 reserved = 8.
		const transfer = await callerA.transfers.create({
			fromBranchId: fixture.branchA.id,
			toBranchId: fixture.branchB.id,
			items: [{ variantId: fixture.variant.id, quantity: 9 }],
		});

		await expect(
			callerA.transfers.dispatch({ transferId: transfer.id }),
		).rejects.toMatchObject({ code: "CONFLICT" });

		expect(await onHand(fixture.variant.id, fixture.branchA.id)).toBe(10);
		expect(await transferMovements(transfer.id)).toHaveLength(0);

		const stillPending = await callerA.transfers.get({
			transferId: transfer.id,
		});
		expect(stillPending.status).toBe("PENDING");
	});
});

describe("stock transfer authorization", () => {
	test("only the source branch can dispatch and only the destination can receive", async () => {
		const fixture = await seedTransfers();
		const callerA = createCaller(db, fixture.inventoryA.session);
		const callerB = createCaller(db, fixture.inventoryB.session);
		const callerC = createCaller(db, fixture.inventoryC.session);

		const transfer = await callerA.transfers.create({
			fromBranchId: fixture.branchA.id,
			toBranchId: fixture.branchB.id,
			items: [{ variantId: fixture.variant.id, quantity: 1 }],
		});

		await expect(
			callerB.transfers.dispatch({ transferId: transfer.id }),
		).rejects.toMatchObject({ code: "FORBIDDEN" });
		await expect(
			callerC.transfers.dispatch({ transferId: transfer.id }),
		).rejects.toMatchObject({ code: "FORBIDDEN" });

		await callerA.transfers.dispatch({ transferId: transfer.id });

		await expect(
			callerA.transfers.receive({ transferId: transfer.id }),
		).rejects.toMatchObject({ code: "FORBIDDEN" });

		const received = await callerB.transfers.receive({
			transferId: transfer.id,
		});
		expect(received.status).toBe("RECEIVED");
	});

	test("list is scoped to the caller's branches", async () => {
		const fixture = await seedTransfers();
		const callerA = createCaller(db, fixture.inventoryA.session);
		const callerB = createCaller(db, fixture.inventoryB.session);
		const owner = createCaller(db, fixture.owner.session);

		const aToB = await callerA.transfers.create({
			fromBranchId: fixture.branchA.id,
			toBranchId: fixture.branchB.id,
			items: [{ variantId: fixture.variant.id, quantity: 1 }],
		});
		const bToC = await callerB.transfers.create({
			fromBranchId: fixture.branchB.id,
			toBranchId: fixture.branchC.id,
			items: [{ variantId: fixture.variant.id, quantity: 1 }],
		});

		const aList = await callerA.transfers.list({});
		expect(aList.map((transfer) => transfer.id)).toEqual([aToB.id]);

		const bList = await callerB.transfers.list({});
		expect(bList.map((transfer) => transfer.id).sort()).toEqual(
			[aToB.id, bToC.id].sort(),
		);

		const ownerList = await owner.transfers.list({});
		expect(ownerList.map((transfer) => transfer.id).sort()).toEqual(
			[aToB.id, bToC.id].sort(),
		);

		await expect(
			callerA.transfers.list({ branchId: fixture.branchB.id }),
		).rejects.toMatchObject({ code: "FORBIDDEN" });
	});

	test("get is forbidden for a transfer outside the caller's branches", async () => {
		const fixture = await seedTransfers();
		const callerA = createCaller(db, fixture.inventoryA.session);
		const callerB = createCaller(db, fixture.inventoryB.session);
		const owner = createCaller(db, fixture.owner.session);

		const bToC = await callerB.transfers.create({
			fromBranchId: fixture.branchB.id,
			toBranchId: fixture.branchC.id,
			items: [{ variantId: fixture.variant.id, quantity: 1 }],
		});

		await expect(
			callerA.transfers.get({ transferId: bToC.id }),
		).rejects.toMatchObject({ code: "FORBIDDEN" });

		const seenByOwner = await owner.transfers.get({ transferId: bToC.id });
		expect(seenByOwner.id).toBe(bToC.id);
		expect(seenByOwner.items[0]?.sku).toBe("JB-DR-001-M-EMR");
	});
});
