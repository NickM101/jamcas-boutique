import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import {
	categories,
	products,
	productVariants,
} from "@jamcas-boutique/db/schema/catalogue";
import { customerProfiles } from "@jamcas-boutique/db/schema/customers";
import {
	inventory,
	stockMovements,
} from "@jamcas-boutique/db/schema/inventory";
import {
	loyaltyAccounts,
	loyaltyRules,
	loyaltyTransactions,
} from "@jamcas-boutique/db/schema/loyalty";
import { refunds } from "@jamcas-boutique/db/schema/returns";
import { sales } from "@jamcas-boutique/db/schema/sales";
import { and, eq } from "drizzle-orm";

import {
	approveReturn,
	cancelReturn,
	completeReturn,
	createReturn,
	getReturn,
	receiveReturn,
	rejectReturn,
} from "./services/returns";
import { createPosSale } from "./services/sales";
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

type FixtureOptions = {
	stock?: number;
	priceMinor?: number;
	points?: number;
	variantCount?: number;
};

/**
 * Branch (with settings) + one product with N variants in stock + owner,
 * branch manager, sales staff, a manager at another branch, a customer with a
 * profile and an active loyalty rule/account.
 */
async function fixture(options: FixtureOptions = {}) {
	const branch = await createBranch(db, "Chuka Main");
	await createBranchSettings(db, branch.id);
	const otherBranch = await createBranch(db, "Chuka Annex");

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
				basePriceMinor: options.priceMinor ?? 100_000,
			})
			.returning(),
	);
	const variantCount = options.variantCount ?? 1;
	const variants = [];
	for (let index = 0; index < variantCount; index += 1) {
		const variant = one(
			await db
				.insert(productVariants)
				.values({
					productId: product.id,
					sku: `SKU-${index}-${randomUUID().slice(0, 8)}`,
					size: "M",
					colour: `Colour ${index}`,
				})
				.returning(),
		);
		await db.insert(inventory).values({
			variantId: variant.id,
			branchId: branch.id,
			quantityOnHand: options.stock ?? 10,
		});
		variants.push(variant);
	}

	const owner = await createStaff(db, { role: "OWNER", branchId: null });
	const manager = await createStaff(db, {
		role: "MANAGER",
		branchId: branch.id,
	});
	const salesStaff = await createStaff(db, {
		role: "SALES",
		branchId: branch.id,
	});
	const otherManager = await createStaff(db, {
		role: "MANAGER",
		branchId: otherBranch.id,
	});
	const customer = await createCustomer(db);
	const profile = one(
		await db
			.insert(customerProfiles)
			.values({
				userId: customer.userId,
				fullName: "Return Customer",
				phone: "+254700000002",
			})
			.returning(),
	);
	await db.insert(loyaltyRules).values({
		earnRatePointsPerHundred: 1,
		redeemValueMinorPerPoint: 100,
		minRedeemPoints: 100,
		maxRedeemPercent: 50,
		effectiveFrom: new Date("2026-01-01T00:00:00Z"),
	});
	const account = one(
		await db
			.insert(loyaltyAccounts)
			.values({
				customerProfileId: profile.id,
				pointsBalance: options.points ?? 0,
			})
			.returning(),
	);

	return {
		branch,
		otherBranch,
		category,
		product,
		variants,
		owner,
		manager,
		salesStaff,
		otherManager,
		customer,
		profile,
		account,
		priceMinor: options.priceMinor ?? 100_000,
	};
}

type Fixture = Awaited<ReturnType<typeof fixture>>;

async function completedSale(
	f: Fixture,
	overrides: Partial<Parameters<typeof createPosSale>[1]> = {},
) {
	return await createPosSale(db, {
		branchId: f.branch.id,
		idempotencyKey: `pos-${randomUUID()}`,
		items: [{ variantId: f.variants[0]?.id ?? "", quantity: 1 }],
		payments: [{ method: "CASH", amountMinor: f.priceMinor }],
		customerProfileId: f.profile.id,
		actorUserId: f.salesStaff.userId,
		...overrides,
	});
}

function saleItemFor(
	sale: Awaited<ReturnType<typeof completedSale>>,
	variantId: string,
) {
	const item = sale.items.find((line) => line.variantId === variantId);
	if (!item) {
		throw new Error("Sale item not found");
	}
	return item;
}

async function requestReturn(
	f: Fixture,
	sale: Awaited<ReturnType<typeof completedSale>>,
	items: Array<{
		saleItemId: string;
		quantity: number;
		condition: "SELLABLE" | "DAMAGED";
		restock?: boolean;
	}>,
	actorUserId: string = f.customer.userId,
) {
	return await createReturn(db, {
		saleId: sale.id,
		items,
		reason: "Does not fit",
		actorUserId,
	});
}

async function accountBalance(customerProfileId: string) {
	const account = one(
		await db
			.select()
			.from(loyaltyAccounts)
			.where(eq(loyaltyAccounts.customerProfileId, customerProfileId)),
	);
	return account.pointsBalance;
}

async function ledger(customerProfileId: string) {
	const account = one(
		await db
			.select()
			.from(loyaltyAccounts)
			.where(eq(loyaltyAccounts.customerProfileId, customerProfileId)),
	);
	return await db
		.select()
		.from(loyaltyTransactions)
		.where(eq(loyaltyTransactions.accountId, account.id))
		.orderBy(loyaltyTransactions.createdAt);
}

describe("return request rules", () => {
	test("rejects a sale completed more than 14 days ago", async () => {
		const f = await fixture();
		const sale = await completedSale(f);
		await db
			.update(sales)
			.set({ completedAt: new Date(Date.now() - 15 * 24 * 60 * 60 * 1000) })
			.where(eq(sales.id, sale.id));

		await expect(
			requestReturn(f, sale, [
				{
					saleItemId: saleItemFor(sale, f.variants[0]?.id ?? "").id,
					quantity: 1,
					condition: "SELLABLE",
				},
			]),
		).rejects.toThrow("14 days");
	});

	test("rejects a non-completed sale", async () => {
		const f = await fixture();
		const sale = await completedSale(f, {
			payments: [{ method: "CASH", amountMinor: 50_000 }],
		});
		expect(sale.status).toBe("PENDING_PAYMENT");

		await expect(
			requestReturn(f, sale, [
				{
					saleItemId: saleItemFor(sale, f.variants[0]?.id ?? "").id,
					quantity: 1,
					condition: "SELLABLE",
				},
			]),
		).rejects.toThrow("completed sales");
	});

	test("rejects a quantity above the sold quantity", async () => {
		const f = await fixture();
		const sale = await completedSale(f, {
			items: [{ variantId: f.variants[0]?.id ?? "", quantity: 2 }],
			payments: [{ method: "CASH", amountMinor: 200_000 }],
		});
		const line = saleItemFor(sale, f.variants[0]?.id ?? "");

		await expect(
			requestReturn(f, sale, [
				{ saleItemId: line.id, quantity: 3, condition: "SELLABLE" },
			]),
		).rejects.toThrow("exceeds");
	});

	test("caps a double return across two requests", async () => {
		const f = await fixture();
		const sale = await completedSale(f, {
			items: [{ variantId: f.variants[0]?.id ?? "", quantity: 3 }],
			payments: [{ method: "CASH", amountMinor: 300_000 }],
		});
		const line = saleItemFor(sale, f.variants[0]?.id ?? "");

		const first = await requestReturn(f, sale, [
			{ saleItemId: line.id, quantity: 1, condition: "SELLABLE" },
		]);
		expect(first.items[0]?.quantity).toBe(1);

		await expect(
			requestReturn(f, sale, [
				{ saleItemId: line.id, quantity: 3, condition: "SELLABLE" },
			]),
		).rejects.toThrow("exceeds");

		const second = await requestReturn(f, sale, [
			{ saleItemId: line.id, quantity: 2, condition: "SELLABLE" },
		]);
		expect(second.items[0]?.quantity).toBe(2);
	});

	test("a rejected request releases its quantity", async () => {
		const f = await fixture();
		const sale = await completedSale(f);
		const line = saleItemFor(sale, f.variants[0]?.id ?? "");

		const request = await requestReturn(f, sale, [
			{ saleItemId: line.id, quantity: 1, condition: "SELLABLE" },
		]);
		await rejectReturn(db, {
			returnId: request.id,
			actorUserId: f.manager.userId,
			reason: "Outside policy",
		});

		const again = await requestReturn(f, sale, [
			{ saleItemId: line.id, quantity: 1, condition: "SELLABLE" },
		]);
		expect(again.status).toBe("REQUESTED");
	});

	test("computes a partial refund proportionally to the sale line", async () => {
		const f = await fixture({ priceMinor: 30_000 });
		const sale = await completedSale(f, {
			items: [{ variantId: f.variants[0]?.id ?? "", quantity: 3 }],
			payments: [{ method: "CASH", amountMinor: 90_000 }],
		});
		const line = saleItemFor(sale, f.variants[0]?.id ?? "");

		const first = await requestReturn(f, sale, [
			{ saleItemId: line.id, quantity: 1, condition: "SELLABLE" },
		]);
		expect(first.items[0]?.refundMinor).toBe(30_000);

		const second = await requestReturn(f, sale, [
			{ saleItemId: line.id, quantity: 2, condition: "SELLABLE" },
		]);
		expect(second.items[0]?.refundMinor).toBe(60_000);
	});

	test("rejects an item that does not belong to the sale", async () => {
		const f = await fixture({ variantCount: 2 });
		const sale = await completedSale(f);
		const otherSale = await completedSale(f);
		const foreignLine = saleItemFor(otherSale, f.variants[0]?.id ?? "");

		await expect(
			requestReturn(f, sale, [
				{ saleItemId: foreignLine.id, quantity: 1, condition: "SELLABLE" },
			]),
		).rejects.toThrow("does not belong");
	});
});

describe("receiving and restocking", () => {
	test("restocks only sellable, restocked items with an audited movement", async () => {
		const f = await fixture({ variantCount: 3, priceMinor: 10_000 });
		const sale = await completedSale(f, {
			items: f.variants.map((variant) => ({
				variantId: variant.id,
				quantity: 1,
			})),
			payments: [{ method: "CASH", amountMinor: 30_000 }],
		});
		const [sellable, damaged, noRestock] = f.variants;
		if (!sellable || !damaged || !noRestock) {
			throw new Error("Expected three variants");
		}

		const request = await requestReturn(f, sale, [
			{
				saleItemId: saleItemFor(sale, sellable.id).id,
				quantity: 1,
				condition: "SELLABLE",
				restock: true,
			},
			{
				saleItemId: saleItemFor(sale, damaged.id).id,
				quantity: 1,
				condition: "DAMAGED",
				restock: true,
			},
			{
				saleItemId: saleItemFor(sale, noRestock.id).id,
				quantity: 1,
				condition: "SELLABLE",
				restock: false,
			},
		]);
		await approveReturn(db, {
			returnId: request.id,
			actorUserId: f.manager.userId,
		});
		await receiveReturn(db, {
			returnId: request.id,
			actorUserId: f.salesStaff.userId,
		});

		const stock = async (variantId: string) =>
			one(
				await db
					.select()
					.from(inventory)
					.where(
						and(
							eq(inventory.variantId, variantId),
							eq(inventory.branchId, f.branch.id),
						),
					),
			);
		// Sale of one unit left 9; only the sellable, restocked item returns.
		expect((await stock(sellable.id)).quantityOnHand).toBe(10);
		expect((await stock(damaged.id)).quantityOnHand).toBe(9);
		expect((await stock(noRestock.id)).quantityOnHand).toBe(9);

		const movements = await db
			.select()
			.from(stockMovements)
			.where(
				and(
					eq(stockMovements.referenceType, "RETURN"),
					eq(stockMovements.referenceId, request.id),
				),
			);
		expect(movements).toHaveLength(1);
		expect(movements[0]?.variantId).toBe(sellable.id);
		expect(movements[0]?.quantityDelta).toBe(1);
		expect(movements[0]?.movementType).toBe("ADJUSTMENT");
		expect(movements[0]?.reasonCode).toBe("RETURN_RESTOCK");
	});

	test("receiving twice does not restock twice", async () => {
		const f = await fixture();
		const sale = await completedSale(f);
		const request = await requestReturn(f, sale, [
			{
				saleItemId: saleItemFor(sale, f.variants[0]?.id ?? "").id,
				quantity: 1,
				condition: "SELLABLE",
			},
		]);
		await approveReturn(db, {
			returnId: request.id,
			actorUserId: f.manager.userId,
		});
		await receiveReturn(db, {
			returnId: request.id,
			actorUserId: f.salesStaff.userId,
		});
		await receiveReturn(db, {
			returnId: request.id,
			actorUserId: f.salesStaff.userId,
		});

		const [row] = await db
			.select()
			.from(inventory)
			.where(eq(inventory.variantId, f.variants[0]?.id ?? ""));
		expect(row?.quantityOnHand).toBe(10);
	});
});

describe("refunds and loyalty compensation", () => {
	test("allocates a split refund across loyalty, cash and card tenders", async () => {
		const f = await fixture({ points: 100 });
		const sale = await completedSale(f, {
			payments: [
				{ method: "CASH", amountMinor: 50_000 },
				{ method: "CARD", amountMinor: 40_000 },
			],
			loyaltyPoints: 100,
		});
		expect(sale.status).toBe("COMPLETED");
		expect(await accountBalance(f.profile.id)).toBe(9);

		const request = await requestReturn(f, sale, [
			{
				saleItemId: saleItemFor(sale, f.variants[0]?.id ?? "").id,
				quantity: 1,
				condition: "SELLABLE",
			},
		]);
		expect(request.items[0]?.refundMinor).toBe(100_000);
		await approveReturn(db, {
			returnId: request.id,
			actorUserId: f.manager.userId,
		});
		await receiveReturn(db, {
			returnId: request.id,
			actorUserId: f.salesStaff.userId,
		});
		const completed = await completeReturn(db, {
			returnId: request.id,
			actorUserId: f.salesStaff.userId,
		});

		const rows = await db
			.select()
			.from(refunds)
			.where(eq(refunds.returnId, request.id));
		const byMethod = new Map(rows.map((row) => [row.method, row]));
		expect(byMethod.get("LOYALTY")?.amountMinor).toBe(10_000);
		expect(byMethod.get("LOYALTY")?.status).toBe("SUCCEEDED");
		expect(byMethod.get("CASH")?.amountMinor).toBe(50_000);
		expect(byMethod.get("CASH")?.status).toBe("SUCCEEDED");
		expect(byMethod.get("CARD")?.amountMinor).toBe(40_000);
		expect(byMethod.get("CARD")?.status).toBe("PENDING");
		expect(byMethod.get("CARD")?.paidAt).toBeNull();
		expect(rows.reduce((sum, row) => sum + row.amountMinor, 0)).toBe(100_000);
		expect(completed.status).toBe("COMPLETED");

		// 100 redeemed points are restored, the 9 earned points reversed.
		const entries = await ledger(f.profile.id);
		const restored = entries.find(
			(entry) => entry.idempotencyKey === `RETURN_LOYALTY:${request.id}`,
		);
		const reversed = entries.find(
			(entry) => entry.idempotencyKey === `RETURN_REVERSE:${request.id}`,
		);
		expect(restored?.type).toBe("ADJUST");
		expect(restored?.pointsDelta).toBe(100);
		expect(reversed?.type).toBe("REVERSE");
		expect(reversed?.pointsDelta).toBe(-9);
		expect(await accountBalance(f.profile.id)).toBe(100);
	});

	test("reverses earned points proportionally on a partial return", async () => {
		const f = await fixture({ priceMinor: 100_000 });
		const sale = await completedSale(f, {
			items: [{ variantId: f.variants[0]?.id ?? "", quantity: 2 }],
			payments: [{ method: "CASH", amountMinor: 200_000 }],
		});
		// Earned 20 points on 200,000 minor units.
		expect(await accountBalance(f.profile.id)).toBe(20);
		const line = saleItemFor(sale, f.variants[0]?.id ?? "");

		const request = await requestReturn(f, sale, [
			{ saleItemId: line.id, quantity: 1, condition: "SELLABLE" },
		]);
		await approveReturn(db, {
			returnId: request.id,
			actorUserId: f.manager.userId,
		});
		await receiveReturn(db, {
			returnId: request.id,
			actorUserId: f.salesStaff.userId,
		});
		await completeReturn(db, {
			returnId: request.id,
			actorUserId: f.salesStaff.userId,
		});

		const entries = await ledger(f.profile.id);
		const reversed = entries.find(
			(entry) => entry.idempotencyKey === `RETURN_REVERSE:${request.id}`,
		);
		expect(reversed?.pointsDelta).toBe(-10);
		expect(await accountBalance(f.profile.id)).toBe(10);
	});

	test("never drives the balance negative and notes the shortfall", async () => {
		const f = await fixture({ points: 5 });
		// Redeem the only 100 points? Use an opening balance of exactly 5 and a
		// sale that earns 10, then spend the 10 before the return completes.
		const sale = await completedSale(f);
		expect(await accountBalance(f.profile.id)).toBe(15);
		await db
			.update(loyaltyAccounts)
			.set({ pointsBalance: 0 })
			.where(eq(loyaltyAccounts.customerProfileId, f.profile.id));

		const request = await requestReturn(f, sale, [
			{
				saleItemId: saleItemFor(sale, f.variants[0]?.id ?? "").id,
				quantity: 1,
				condition: "SELLABLE",
			},
		]);
		await approveReturn(db, {
			returnId: request.id,
			actorUserId: f.manager.userId,
		});
		await receiveReturn(db, {
			returnId: request.id,
			actorUserId: f.salesStaff.userId,
		});
		await completeReturn(db, {
			returnId: request.id,
			actorUserId: f.salesStaff.userId,
		});

		expect(await accountBalance(f.profile.id)).toBe(0);
		const entries = await ledger(f.profile.id);
		const reversed = entries.find(
			(entry) => entry.idempotencyKey === `RETURN_REVERSE:${request.id}`,
		);
		expect(reversed).toBeUndefined();
	});

	test("completion is idempotent", async () => {
		const f = await fixture({ points: 100 });
		const sale = await completedSale(f, {
			payments: [{ method: "CASH", amountMinor: 90_000 }],
			loyaltyPoints: 100,
		});
		const request = await requestReturn(f, sale, [
			{
				saleItemId: saleItemFor(sale, f.variants[0]?.id ?? "").id,
				quantity: 1,
				condition: "SELLABLE",
			},
		]);
		await approveReturn(db, {
			returnId: request.id,
			actorUserId: f.manager.userId,
		});
		await receiveReturn(db, {
			returnId: request.id,
			actorUserId: f.salesStaff.userId,
		});
		const first = await completeReturn(db, {
			returnId: request.id,
			actorUserId: f.salesStaff.userId,
		});
		const refundsAfterFirst = await db
			.select()
			.from(refunds)
			.where(eq(refunds.returnId, request.id));
		const ledgerAfterFirst = await ledger(f.profile.id);

		const second = await completeReturn(db, {
			returnId: request.id,
			actorUserId: f.salesStaff.userId,
		});

		expect(second.status).toBe("COMPLETED");
		expect(second.refunds).toHaveLength(first.refunds.length);
		expect(
			await db.select().from(refunds).where(eq(refunds.returnId, request.id)),
		).toHaveLength(refundsAfterFirst.length);
		expect(await ledger(f.profile.id)).toHaveLength(ledgerAfterFirst.length);
	});
});

describe("history and cancellation", () => {
	test("records every status transition", async () => {
		const f = await fixture();
		const sale = await completedSale(f);
		const request = await requestReturn(f, sale, [
			{
				saleItemId: saleItemFor(sale, f.variants[0]?.id ?? "").id,
				quantity: 1,
				condition: "SELLABLE",
			},
		]);
		await approveReturn(db, {
			returnId: request.id,
			actorUserId: f.manager.userId,
		});
		await receiveReturn(db, {
			returnId: request.id,
			actorUserId: f.salesStaff.userId,
		});
		const detail = await completeReturn(db, {
			returnId: request.id,
			actorUserId: f.salesStaff.userId,
		});

		expect(detail.history.map((row) => row.toStatus)).toEqual([
			"REQUESTED",
			"APPROVED",
			"RECEIVED",
			"COMPLETED",
		]);
		expect(detail.history.map((row) => row.fromStatus)).toEqual([
			null,
			"REQUESTED",
			"APPROVED",
			"RECEIVED",
		]);
	});

	test("a customer may cancel a requested return but not an approved one", async () => {
		const f = await fixture();
		const sale = await completedSale(f);
		const request = await requestReturn(f, sale, [
			{
				saleItemId: saleItemFor(sale, f.variants[0]?.id ?? "").id,
				quantity: 1,
				condition: "SELLABLE",
			},
		]);

		await approveReturn(db, {
			returnId: request.id,
			actorUserId: f.manager.userId,
		});
		await expect(
			cancelReturn(db, {
				returnId: request.id,
				actorUserId: f.customer.userId,
				byCustomer: true,
			}),
		).rejects.toThrow("requested return");

		const cancelled = await cancelReturn(db, {
			returnId: request.id,
			actorUserId: f.manager.userId,
			reason: "Customer changed their mind",
		});
		expect(cancelled.status).toBe("CANCELLED");
	});

	test("a completed return cannot be cancelled", async () => {
		const f = await fixture();
		const sale = await completedSale(f);
		const request = await requestReturn(f, sale, [
			{
				saleItemId: saleItemFor(sale, f.variants[0]?.id ?? "").id,
				quantity: 1,
				condition: "SELLABLE",
			},
		]);
		await approveReturn(db, {
			returnId: request.id,
			actorUserId: f.manager.userId,
		});
		await receiveReturn(db, {
			returnId: request.id,
			actorUserId: f.salesStaff.userId,
		});
		await completeReturn(db, {
			returnId: request.id,
			actorUserId: f.salesStaff.userId,
		});

		await expect(
			cancelReturn(db, {
				returnId: request.id,
				actorUserId: f.manager.userId,
			}),
		).rejects.toThrow("completed return");
	});
});

describe("return authorization", () => {
	async function requestedReturn(f: Fixture) {
		const sale = await completedSale(f);
		return await requestReturn(f, sale, [
			{
				saleItemId: saleItemFor(sale, f.variants[0]?.id ?? "").id,
				quantity: 1,
				condition: "SELLABLE",
			},
		]);
	}

	test("the owning customer can request, read and cancel", async () => {
		const f = await fixture();
		const sale = await completedSale(f);
		const caller = createCaller(db, f.customer.session);
		const request = await caller.returns.request({
			saleId: sale.id,
			items: [
				{
					saleItemId: saleItemFor(sale, f.variants[0]?.id ?? "").id,
					quantity: 1,
					condition: "SELLABLE",
				},
			],
			reason: "Too small",
		});
		expect(request.status).toBe("REQUESTED");

		const mine = await caller.returns.mine({});
		expect(mine.map((row) => row.id)).toContain(request.id);
		const detail = await caller.returns.get({ returnId: request.id });
		expect(detail.id).toBe(request.id);

		const cancelled = await caller.returns.cancel({ returnId: request.id });
		expect(cancelled.status).toBe("CANCELLED");
	});

	test("a customer cannot approve or read another customer's return", async () => {
		const f = await fixture();
		const request = await requestedReturn(f);

		await expect(
			createCaller(db, f.customer.session).returns.approve({
				returnId: request.id,
			}),
		).rejects.toMatchObject({ code: "FORBIDDEN" });

		const other = await createCustomer(db);
		await db.insert(customerProfiles).values({
			userId: other.userId,
			fullName: "Other Customer",
		});
		await expect(
			createCaller(db, other.session).returns.get({ returnId: request.id }),
		).rejects.toMatchObject({ code: "FORBIDDEN" });

		// The owning customer can still read it.
		const own = await createCaller(db, f.customer.session).returns.get({
			returnId: request.id,
		});
		expect(own.id).toBe(request.id);
	});

	test("SALES cannot approve; a MANAGER at another branch is forbidden", async () => {
		const f = await fixture();
		const request = await requestedReturn(f);

		await expect(
			createCaller(db, f.salesStaff.session).returns.approve({
				returnId: request.id,
			}),
		).rejects.toMatchObject({ code: "FORBIDDEN" });

		await expect(
			createCaller(db, f.otherManager.session).returns.approve({
				returnId: request.id,
			}),
		).rejects.toMatchObject({ code: "FORBIDDEN" });

		const approved = await createCaller(db, f.manager.session).returns.approve({
			returnId: request.id,
		});
		expect(approved.status).toBe("APPROVED");
	});

	test("staff can process a branch return end to end", async () => {
		const f = await fixture();
		const request = await requestedReturn(f);
		const manager = createCaller(db, f.manager.session);
		const sales = createCaller(db, f.salesStaff.session);

		await manager.returns.approve({ returnId: request.id });
		await sales.returns.receive({ returnId: request.id });
		const completed = await sales.returns.complete({ returnId: request.id });
		expect(completed.status).toBe("COMPLETED");

		const list = await sales.returns.list({});
		expect(list.map((row) => row.id)).toContain(request.id);
		const detail = await getReturn(db, request.id);
		expect(detail.refunds.length).toBeGreaterThan(0);
	});

	test("rejecting requires a management role and a reason", async () => {
		const f = await fixture();
		const request = await requestedReturn(f);

		await expect(
			createCaller(db, f.salesStaff.session).returns.reject({
				returnId: request.id,
				reason: "Not eligible",
			}),
		).rejects.toMatchObject({ code: "FORBIDDEN" });

		const rejected = await createCaller(db, f.manager.session).returns.reject({
			returnId: request.id,
			reason: "Not eligible",
		});
		expect(rejected.status).toBe("REJECTED");
	});
});
