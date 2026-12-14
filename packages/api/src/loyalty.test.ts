import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import {
	categories,
	products,
	productVariants,
} from "@jamcas-boutique/db/schema/catalogue";
import { customerProfiles } from "@jamcas-boutique/db/schema/customers";
import { inventory } from "@jamcas-boutique/db/schema/inventory";
import {
	loyaltyAccounts,
	loyaltyRules,
	loyaltyTransactions,
} from "@jamcas-boutique/db/schema/loyalty";
import { payments } from "@jamcas-boutique/db/schema/sales";
import { eq } from "drizzle-orm";

import {
	adjustPoints,
	earnForSale,
	getLoyaltySummary,
	previewRedemption,
	redeemForSale,
	reverseSaleAward,
} from "./services/loyalty";
import { MockPaymentProvider } from "./services/payments";
import {
	addPosPayment,
	cancelSale,
	completeSale,
	confirmOnlinePayment,
	createOnlineCheckout,
	createPosSale,
	expireOnlineSales,
} from "./services/sales";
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
	earnRate?: number;
	redeemValue?: number;
	minRedeem?: number;
	maxPercent?: number;
	points?: number;
};

/**
 * Branch + one in-stock variant + staff + customer profile + active loyalty
 * rule + loyalty account. Prices default to KES 1,000 (100,000 minor units).
 */
async function fixture(options: FixtureOptions = {}) {
	const branch = await createBranch(db, "Chuka Main");
	await createBranchSettings(db, branch.id);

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
	await db.insert(inventory).values({
		variantId: variant.id,
		branchId: branch.id,
		quantityOnHand: options.stock ?? 5,
	});

	const staff = await createStaff(db, {
		role: "SALES",
		branchId: branch.id,
	});
	const owner = await createStaff(db, { role: "OWNER", branchId: null });
	const customer = await createCustomer(db);
	const profile = one(
		await db
			.insert(customerProfiles)
			.values({
				userId: customer.userId,
				fullName: "Loyalty Customer",
				phone: "+254700000001",
			})
			.returning(),
	);
	const rule = one(
		await db
			.insert(loyaltyRules)
			.values({
				earnRatePointsPerHundred: options.earnRate ?? 1,
				redeemValueMinorPerPoint: options.redeemValue ?? 100,
				minRedeemPoints: options.minRedeem ?? 100,
				maxRedeemPercent: options.maxPercent ?? 50,
				effectiveFrom: new Date("2026-01-01T00:00:00Z"),
			})
			.returning(),
	);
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
		category,
		product,
		variant,
		staff,
		owner,
		customer,
		profile,
		rule,
		account,
	};
}

type Fixture = Awaited<ReturnType<typeof fixture>>;

function posInput(
	f: Fixture,
	overrides: Partial<Parameters<typeof createPosSale>[1]> = {},
): Parameters<typeof createPosSale>[1] {
	return {
		branchId: f.branch.id,
		idempotencyKey: `pos-${randomUUID()}`,
		items: [{ variantId: f.variant.id, quantity: 1 }],
		payments: [{ method: "CASH", amountMinor: 100_000 }],
		customerProfileId: f.profile.id,
		actorUserId: f.staff.userId,
		...overrides,
	};
}

function onlineInput(
	f: Fixture,
	provider: MockPaymentProvider,
	overrides: Partial<Parameters<typeof createOnlineCheckout>[1]> = {},
): Parameters<typeof createOnlineCheckout>[1] {
	return {
		customerUserId: f.customer.userId,
		branchId: f.branch.id,
		items: [{ variantId: f.variant.id, quantity: 1 }],
		provider,
		...overrides,
	};
}

async function accountRow(customerProfileId: string) {
	return one(
		await db
			.select()
			.from(loyaltyAccounts)
			.where(eq(loyaltyAccounts.customerProfileId, customerProfileId)),
	);
}

async function ledger(customerProfileId: string) {
	const account = await accountRow(customerProfileId);
	return await db
		.select()
		.from(loyaltyTransactions)
		.where(eq(loyaltyTransactions.accountId, account.id))
		.orderBy(loyaltyTransactions.createdAt);
}

describe("earning", () => {
	test("awards once per completed sale; a repeat call does not duplicate", async () => {
		const f = await fixture();
		const sale = await createPosSale(db, posInput(f));
		expect(sale.status).toBe("COMPLETED");

		expect((await accountRow(f.profile.id)).pointsBalance).toBe(10);
		const first = await ledger(f.profile.id);
		expect(first).toHaveLength(1);
		expect(first[0]?.type).toBe("EARN");
		expect(first[0]?.pointsDelta).toBe(10);

		await db.transaction(async (tx) => {
			await earnForSale(tx, sale.id);
		});

		expect((await accountRow(f.profile.id)).pointsBalance).toBe(10);
		expect(await ledger(f.profile.id)).toHaveLength(1);
	});

	test("does not earn on a pending or partially paid sale", async () => {
		const f = await fixture();
		const sale = await createPosSale(
			db,
			posInput(f, {
				payments: [{ method: "CASH", amountMinor: 50_000 }],
			}),
		);
		expect(sale.status).toBe("PENDING_PAYMENT");

		await db.transaction(async (tx) => {
			expect(await earnForSale(tx, sale.id)).toBe(0);
		});

		expect((await accountRow(f.profile.id)).pointsBalance).toBe(0);
		expect(await ledger(f.profile.id)).toHaveLength(0);
	});

	test("settling the balance later earns on the full non-loyalty amount", async () => {
		const f = await fixture();
		const sale = await createPosSale(
			db,
			posInput(f, {
				payments: [{ method: "CASH", amountMinor: 40_000 }],
			}),
		);
		expect(sale.status).toBe("PENDING_PAYMENT");

		await addPosPayment(db, {
			saleId: sale.id,
			method: "MPESA",
			amountMinor: 60_000,
			idempotencyKey: `pay-${randomUUID()}`,
			actorUserId: f.staff.userId,
		});

		expect((await accountRow(f.profile.id)).pointsBalance).toBe(10);
		expect(await ledger(f.profile.id)).toHaveLength(1);
	});

	test("never earns on the loyalty tender portion", async () => {
		const f = await fixture({ points: 100 });
		const sale = await createPosSale(
			db,
			posInput(f, {
				payments: [{ method: "CASH", amountMinor: 90_000 }],
				loyaltyPoints: 100,
			}),
		);

		expect(sale.status).toBe("COMPLETED");
		expect(sale.amountPaidMinor).toBe(100_000);
		const loyaltyPayment = sale.payments.find(
			(payment) => payment.method === "LOYALTY",
		);
		expect(loyaltyPayment?.amountMinor).toBe(10_000);

		const entries = await ledger(f.profile.id);
		const earned = entries.find((entry) => entry.type === "EARN");
		expect(earned?.pointsDelta).toBe(9);
		// 100 opening - 100 redeemed + 9 earned.
		expect((await accountRow(f.profile.id)).pointsBalance).toBe(9);
	});

	test("online payment earns on confirmation and completion is idempotent", async () => {
		const f = await fixture();
		const provider = new MockPaymentProvider();
		const checkout = await createOnlineCheckout(db, {
			customerUserId: f.customer.userId,
			branchId: f.branch.id,
			items: [{ variantId: f.variant.id, quantity: 1 }],
			provider,
		});

		expect((await accountRow(f.profile.id)).pointsBalance).toBe(0);
		const confirmed = await confirmOnlinePayment(db, {
			reference: checkout.reference,
			provider,
		});
		expect(confirmed.outcome).toBe("CONFIRMED");
		expect((await accountRow(f.profile.id)).pointsBalance).toBe(10);

		await completeSale(db, {
			saleId: confirmed.sale.id,
			actorUserId: f.staff.userId,
		});
		expect((await accountRow(f.profile.id)).pointsBalance).toBe(10);
		expect(await ledger(f.profile.id)).toHaveLength(1);
	});
});

describe("redemption", () => {
	test("previews the value, cap and a reason when the request is invalid", async () => {
		const f = await fixture({ points: 1_000 });

		const ok = await previewRedemption(db, {
			customerProfileId: f.profile.id,
			saleTotalMinor: 100_000,
			points: 100,
		});
		expect(ok.valueMinor).toBe(10_000);
		expect(ok.maxValueMinor).toBe(50_000);
		expect(ok.maxRedeemablePoints).toBe(500);
		expect(ok.reason).toBeUndefined();

		const belowMinimum = await previewRedemption(db, {
			customerProfileId: f.profile.id,
			saleTotalMinor: 100_000,
			points: 50,
		});
		expect(belowMinimum.reason).toContain("At least 100 points");

		const overCap = await previewRedemption(db, {
			customerProfileId: f.profile.id,
			saleTotalMinor: 100_000,
			points: 600,
		});
		expect(overCap.reason).toContain("50%");
	});

	test("creates the LOYALTY payment and debits the ledger", async () => {
		const f = await fixture({ points: 200 });
		const sale = await createPosSale(
			db,
			posInput(f, {
				payments: [{ method: "CASH", amountMinor: 90_000 }],
				loyaltyPoints: 100,
			}),
		);

		const salePayments = await db
			.select()
			.from(payments)
			.where(eq(payments.saleId, sale.id));
		const loyaltyPayment = salePayments.find((row) => row.method === "LOYALTY");
		expect(loyaltyPayment?.status).toBe("SUCCEEDED");
		expect(loyaltyPayment?.provider).toBe("LOYALTY");
		expect(loyaltyPayment?.amountMinor).toBe(10_000);
		expect(loyaltyPayment?.idempotencyKey).toBe(`${sale.id}:loyalty`);

		const entries = await ledger(f.profile.id);
		const redeemed = entries.find((entry) => entry.type === "REDEEM");
		expect(redeemed?.pointsDelta).toBe(-100);
		expect(redeemed?.balanceAfter).toBe(100);
		expect(redeemed?.paymentId).toBe(loyaltyPayment?.id);

		expect(sale.amountPaidMinor).toBe(100_000);
		expect(sale.balanceDueMinor).toBe(0);
	});

	test("rejects below-minimum, over-balance, over-cap and over-due redemptions", async () => {
		const belowMinimum = await fixture({ points: 50 });
		await expect(
			createPosSale(
				db,
				posInput(belowMinimum, {
					payments: [{ method: "CASH", amountMinor: 90_000 }],
					loyaltyPoints: 50,
				}),
			),
		).rejects.toThrow("At least 100 points are required");

		const overBalance = await fixture({ points: 100 });
		await expect(
			createPosSale(
				db,
				posInput(overBalance, {
					payments: [{ method: "CASH", amountMinor: 90_000 }],
					loyaltyPoints: 150,
				}),
			),
		).rejects.toThrow("Not enough points");

		const overCap = await fixture({ points: 1_000 });
		await expect(
			createPosSale(
				db,
				posInput(overCap, {
					payments: [{ method: "CASH", amountMinor: 40_000 }],
					loyaltyPoints: 600,
				}),
			),
		).rejects.toThrow("At most 50% of the sale total");

		const overDue = await fixture({ points: 100 });
		await expect(
			createPosSale(
				db,
				posInput(overDue, {
					payments: [{ method: "CASH", amountMinor: 95_000 }],
					loyaltyPoints: 100,
				}),
			),
		).rejects.toThrow("Redemption exceeds the outstanding balance");
	});

	test("requires a customer profile when redeeming", async () => {
		const f = await fixture({ points: 100 });
		await expect(
			createPosSale(
				db,
				posInput(f, {
					customerProfileId: null,
					payments: [{ method: "CASH", amountMinor: 90_000 }],
					loyaltyPoints: 100,
				}),
			),
		).rejects.toThrow("Loyalty redemption requires a customer profile");
	});

	test("concurrent redemptions cannot overdraw the account", async () => {
		const f = await fixture({ stock: 5, points: 150 });
		const input = () =>
			posInput(f, {
				payments: [{ method: "CASH", amountMinor: 90_000 }],
				loyaltyPoints: 100,
			});

		const results = await Promise.allSettled([
			createPosSale(db, input()),
			createPosSale(db, input()),
		]);

		const fulfilled = results.filter((result) => result.status === "fulfilled");
		const rejected = results.filter((result) => result.status === "rejected");
		expect(fulfilled).toHaveLength(1);
		expect(rejected).toHaveLength(1);
		expect(
			(await accountRow(f.profile.id)).pointsBalance,
		).toBeGreaterThanOrEqual(0);
		// Winner: 150 - 100 redeemed + 9 earned.
		expect((await accountRow(f.profile.id)).pointsBalance).toBe(59);
	});

	test("redeemForSale is idempotent for the same sale", async () => {
		const f = await fixture({ points: 200 });
		const sale = await createPosSale(
			db,
			posInput(f, {
				payments: [{ method: "CASH", amountMinor: 90_000 }],
			}),
		);
		expect((await accountRow(f.profile.id)).pointsBalance).toBe(200);

		const paid = await db.transaction(async (tx) =>
			redeemForSale(tx, {
				saleId: sale.id,
				customerProfileId: f.profile.id,
				saleTotalMinor: sale.totalMinor,
				points: 100,
				actorUserId: f.staff.userId,
			}),
		);
		const again = await db.transaction(async (tx) =>
			redeemForSale(tx, {
				saleId: sale.id,
				customerProfileId: f.profile.id,
				saleTotalMinor: sale.totalMinor,
				points: 100,
				actorUserId: f.staff.userId,
			}),
		);

		expect(paid).toBe(10_000);
		expect(again).toBe(10_000);
		expect((await accountRow(f.profile.id)).pointsBalance).toBe(100);
		expect(
			(await ledger(f.profile.id)).filter((entry) => entry.type === "REDEEM"),
		).toHaveLength(1);
	});
});

describe("online redemption", () => {
	test("reserves points and charges the provider only the non-loyalty amount", async () => {
		const f = await fixture({ points: 500 });
		const provider = new MockPaymentProvider();

		const checkout = await createOnlineCheckout(
			db,
			onlineInput(f, provider, { loyaltyPoints: 100 }),
		);

		expect(checkout.sale.status).toBe("PENDING_PAYMENT");
		expect(checkout.sale.loyaltyPointsRequested).toBe(100);
		expect(checkout.sale.loyaltyValueMinor).toBe(10_000);
		// The sale total and balance due stay the full merchandise total.
		expect(checkout.sale.totalMinor).toBe(100_000);
		expect(checkout.sale.balanceDueMinor).toBe(100_000);

		const initialized = await provider.verify(checkout.reference);
		expect(initialized.amountMinor).toBe(90_000);

		const account = await accountRow(f.profile.id);
		expect(account.pointsHeld).toBe(100);
		expect(account.pointsBalance).toBe(500);
	});

	test("a second checkout cannot spend held points", async () => {
		const f = await fixture({ points: 150 });
		const provider = new MockPaymentProvider();
		await createOnlineCheckout(
			db,
			onlineInput(f, provider, { loyaltyPoints: 100 }),
		);

		await expect(
			createOnlineCheckout(
				db,
				onlineInput(f, provider, { loyaltyPoints: 100 }),
			),
		).rejects.toThrow("Not enough points");

		// POS redemption also sees only the unheld balance.
		await expect(
			createPosSale(
				db,
				posInput(f, {
					payments: [{ method: "CASH", amountMinor: 90_000 }],
					loyaltyPoints: 100,
				}),
			),
		).rejects.toThrow("Not enough points");

		const account = await accountRow(f.profile.id);
		expect(account.pointsHeld).toBe(100);
		expect(account.pointsBalance).toBe(150);
	});

	test("confirmation commits the hold, records the LOYALTY tender and earns on the reduced amount", async () => {
		const f = await fixture({ points: 200 });
		const provider = new MockPaymentProvider();
		const checkout = await createOnlineCheckout(
			db,
			onlineInput(f, provider, { loyaltyPoints: 100 }),
		);

		const confirmed = await confirmOnlinePayment(db, {
			reference: checkout.reference,
			provider,
			eventId: "evt-loyalty-commit",
		});
		expect(confirmed.outcome).toBe("CONFIRMED");
		expect(confirmed.sale.status).toBe("PAID");
		expect(confirmed.sale.amountPaidMinor).toBe(100_000);
		expect(confirmed.sale.balanceDueMinor).toBe(0);

		const paymentRows = await db
			.select()
			.from(payments)
			.where(eq(payments.saleId, checkout.sale.id));
		const loyaltyPayment = paymentRows.find((row) => row.method === "LOYALTY");
		expect(loyaltyPayment?.status).toBe("SUCCEEDED");
		expect(loyaltyPayment?.provider).toBe("LOYALTY");
		expect(loyaltyPayment?.amountMinor).toBe(10_000);
		expect(loyaltyPayment?.idempotencyKey).toBe(`${checkout.sale.id}:loyalty`);
		const providerPayment = paymentRows.find((row) => row.provider === "MOCK");
		expect(providerPayment?.amountMinor).toBe(90_000);

		const entries = await ledger(f.profile.id);
		const redeemed = entries.find((entry) => entry.type === "REDEEM");
		expect(redeemed?.pointsDelta).toBe(-100);
		expect(redeemed?.balanceAfter).toBe(100);
		expect(redeemed?.idempotencyKey).toBe(`REDEEM:${checkout.sale.id}`);
		const earned = entries.find((entry) => entry.type === "EARN");
		// 200 opening - 100 redeemed, then 9 earned on KES 900.
		expect(earned?.pointsDelta).toBe(9);

		const account = await accountRow(f.profile.id);
		expect(account.pointsHeld).toBe(0);
		expect(account.pointsBalance).toBe(109);
	});

	test("expiry releases the hold exactly once", async () => {
		const f = await fixture({ points: 100 });
		const provider = new MockPaymentProvider();
		const checkout = await createOnlineCheckout(
			db,
			onlineInput(f, provider, { loyaltyPoints: 100 }),
		);

		const first = await expireOnlineSales(db, {
			now: new Date(Date.now() + 31 * 60_000),
		});
		expect(first.expired).toBe(1);
		expect((await accountRow(f.profile.id)).pointsHeld).toBe(0);
		expect((await accountRow(f.profile.id)).pointsBalance).toBe(100);

		const second = await expireOnlineSales(db, {
			now: new Date(Date.now() + 31 * 60_000),
		});
		expect(second.expired).toBe(0);
		expect((await accountRow(f.profile.id)).pointsHeld).toBe(0);

		const late = await confirmOnlinePayment(db, {
			reference: checkout.reference,
			provider,
		});
		expect(late.outcome).toBe("IGNORED");
		expect((await accountRow(f.profile.id)).pointsHeld).toBe(0);
	});

	test("cancellation releases the hold exactly once", async () => {
		const f = await fixture({ points: 100 });
		const provider = new MockPaymentProvider();
		const checkout = await createOnlineCheckout(
			db,
			onlineInput(f, provider, { loyaltyPoints: 100 }),
		);

		await cancelSale(db, {
			saleId: checkout.sale.id,
			actorUserId: f.customer.userId,
		});
		expect((await accountRow(f.profile.id)).pointsHeld).toBe(0);

		const second = await cancelSale(db, {
			saleId: checkout.sale.id,
			actorUserId: f.customer.userId,
		});
		expect(second.alreadyCancelled).toBe(true);
		expect((await accountRow(f.profile.id)).pointsHeld).toBe(0);
		expect((await accountRow(f.profile.id)).pointsBalance).toBe(100);
	});

	test("a failed or mismatched payment leaves the hold until expiry", async () => {
		const f = await fixture({ points: 100 });
		const provider = new MockPaymentProvider();
		const checkout = await createOnlineCheckout(
			db,
			onlineInput(f, provider, { loyaltyPoints: 100 }),
		);

		provider.setStatus(checkout.reference, "FAILED");
		const failed = await confirmOnlinePayment(db, {
			reference: checkout.reference,
			provider,
		});
		expect(failed.outcome).toBe("FAILED");
		expect((await accountRow(f.profile.id)).pointsHeld).toBe(100);

		provider.setStatus(checkout.reference, "SUCCEEDED");
		provider.setAmount(checkout.reference, 100_000);
		await expect(
			confirmOnlinePayment(db, { reference: checkout.reference, provider }),
		).rejects.toThrow("Payment amount does not match the sale total");
		expect((await accountRow(f.profile.id)).pointsHeld).toBe(100);

		await expireOnlineSales(db, {
			now: new Date(Date.now() + 31 * 60_000),
		});
		expect((await accountRow(f.profile.id)).pointsHeld).toBe(0);
		expect((await accountRow(f.profile.id)).pointsBalance).toBe(100);
	});

	test("preview uses available points and the router scopes it to the customer", async () => {
		const f = await fixture({ points: 1_000, maxPercent: 100 });
		const provider = new MockPaymentProvider();
		await createOnlineCheckout(
			db,
			onlineInput(f, provider, { loyaltyPoints: 200 }),
		);

		const preview = await previewRedemption(db, {
			customerProfileId: f.profile.id,
			saleTotalMinor: 100_000,
			points: 500,
		});
		expect(preview.maxRedeemablePoints).toBe(800);
		expect(preview.reason).toBeUndefined();

		const overAvailable = await previewRedemption(db, {
			customerProfileId: f.profile.id,
			saleTotalMinor: 100_000,
			points: 900,
		});
		expect(overAvailable.reason).toBe("Not enough points");

		const viaRouter = await createCaller(
			db,
			f.customer.session,
		).loyalty.redemptionPreview({
			saleTotalMinor: 100_000,
			points: 500,
		});
		expect(viaRouter).toMatchObject({
			maxRedeemablePoints: 800,
			valueMinor: 50_000,
		});

		const stranger = await createCustomer(db);
		const empty = await createCaller(
			db,
			stranger.session,
		).loyalty.redemptionPreview({
			saleTotalMinor: 100_000,
			points: 500,
		});
		expect(empty.maxRedeemablePoints).toBe(0);
		expect(empty.reason).toBe("Not enough points");
	});

	test("concurrent confirmations do not double-debit", async () => {
		const f = await fixture({ points: 200 });
		const provider = new MockPaymentProvider();
		const checkout = await createOnlineCheckout(
			db,
			onlineInput(f, provider, { loyaltyPoints: 100 }),
		);

		const results = await Promise.allSettled([
			confirmOnlinePayment(db, {
				reference: checkout.reference,
				provider,
				eventId: "evt-concurrent-a",
			}),
			confirmOnlinePayment(db, {
				reference: checkout.reference,
				provider,
				eventId: "evt-concurrent-b",
			}),
		]);

		expect(results.every((result) => result.status === "fulfilled")).toBe(true);
		const outcomes = results
			.filter(
				(
					result,
				): result is PromiseFulfilledResult<
					Awaited<ReturnType<typeof confirmOnlinePayment>>
				> => result.status === "fulfilled",
			)
			.map((result) => result.value.outcome)
			.sort();
		expect(outcomes).toEqual(["ALREADY_CONFIRMED", "CONFIRMED"]);

		const paymentRows = await db
			.select()
			.from(payments)
			.where(eq(payments.saleId, checkout.sale.id));
		expect(paymentRows.filter((row) => row.method === "LOYALTY")).toHaveLength(
			1,
		);
		const entries = await ledger(f.profile.id);
		expect(entries.filter((entry) => entry.type === "REDEEM")).toHaveLength(1);

		const account = await accountRow(f.profile.id);
		expect(account.pointsHeld).toBe(0);
		expect(account.pointsBalance).toBe(109);
	});
});

describe("adjustments and reversals", () => {
	test("router adjust requires a management role", async () => {
		const f = await fixture();
		const input = {
			customerProfileId: f.profile.id,
			pointsDelta: 50,
			reason: "Goodwill",
		};

		await expect(
			createCaller(db, f.customer.session).loyalty.adjust(input),
		).rejects.toMatchObject({ code: "FORBIDDEN" });
		await expect(
			createCaller(db, f.staff.session).loyalty.adjust(input),
		).rejects.toMatchObject({ code: "FORBIDDEN" });

		const result = await createCaller(db, f.owner.session).loyalty.adjust(
			input,
		);
		expect(result.account.pointsBalance).toBe(50);
		expect(result.transaction.type).toBe("ADJUST");
		expect(result.transaction.reason).toBe("Goodwill");
	});

	test("adjust requires a reason and cannot go negative", async () => {
		const f = await fixture();

		await expect(
			adjustPoints(db, {
				customerProfileId: f.profile.id,
				pointsDelta: 10,
				reason: "   ",
				actorUserId: f.owner.userId,
			}),
		).rejects.toThrow("A reason is required");

		await expect(
			createCaller(db, f.owner.session).loyalty.adjust({
				customerProfileId: f.profile.id,
				pointsDelta: -10,
				reason: "Correction",
			}),
		).rejects.toMatchObject({ code: "CONFLICT" });

		expect((await accountRow(f.profile.id)).pointsBalance).toBe(0);
	});

	test("reversal is compensating and idempotent", async () => {
		const f = await fixture();
		const sale = await createPosSale(db, posInput(f));
		expect((await accountRow(f.profile.id)).pointsBalance).toBe(10);

		const first = await reverseSaleAward(db, {
			saleId: sale.id,
			reason: "Customer refund",
			actorUserId: f.owner.userId,
		});
		expect(first.reversed).toBe(true);
		expect((await accountRow(f.profile.id)).pointsBalance).toBe(0);

		const second = await reverseSaleAward(db, {
			saleId: sale.id,
			reason: "Customer refund",
			actorUserId: f.owner.userId,
		});
		expect(second.reversed).toBe(false);
		expect(second.alreadyReversed).toBe(true);

		const entries = await ledger(f.profile.id);
		expect(entries.map((entry) => entry.type).sort()).toEqual([
			"EARN",
			"REVERSE",
		]);
		expect(entries.find((entry) => entry.type === "EARN")).toBeDefined();
		expect((await accountRow(f.profile.id)).pointsBalance).toBe(0);
	});

	test("reversal without an award is a no-op", async () => {
		const f = await fixture();
		const sale = await createPosSale(
			db,
			posInput(f, {
				payments: [{ method: "CASH", amountMinor: 50_000 }],
			}),
		);

		const result = await reverseSaleAward(db, {
			saleId: sale.id,
			reason: "Nothing to reverse",
			actorUserId: f.owner.userId,
		});
		expect(result.reversed).toBe(false);
		expect(result.transaction).toBeNull();
	});
});

describe("ledger consistency and privacy", () => {
	test("the account projection equals the latest ledger balance", async () => {
		const f = await fixture();
		await adjustPoints(db, {
			customerProfileId: f.profile.id,
			pointsDelta: 100,
			reason: "Opening balance",
			actorUserId: f.owner.userId,
		});
		await createPosSale(
			db,
			posInput(f, {
				payments: [{ method: "CASH", amountMinor: 90_000 }],
				loyaltyPoints: 100,
			}),
		);
		await adjustPoints(db, {
			customerProfileId: f.profile.id,
			pointsDelta: 50,
			reason: "Goodwill",
			actorUserId: f.owner.userId,
		});

		const entries = await ledger(f.profile.id);
		const account = await accountRow(f.profile.id);
		expect(entries.at(-1)?.balanceAfter).toBe(account.pointsBalance);
		expect(entries.reduce((sum, entry) => sum + entry.pointsDelta, 0)).toBe(
			account.pointsBalance,
		);
		expect(account.pointsBalance).toBe(59);
	});

	test("a customer only reads their own summary", async () => {
		const f = await fixture();
		await createPosSale(db, posInput(f));

		const other = await createCustomer(db);
		const otherProfile = one(
			await db
				.insert(customerProfiles)
				.values({ userId: other.userId, fullName: "Other Customer" })
				.returning(),
		);
		await adjustPoints(db, {
			customerProfileId: otherProfile.id,
			pointsDelta: 999,
			reason: "Other customer's points",
			actorUserId: f.owner.userId,
		});

		const mine = await getLoyaltySummary(db, f.customer.userId);
		expect(mine.pointsBalance).toBe(10);
		expect(
			mine.transactions.every((entry) => entry.accountId === f.account.id),
		).toBe(true);

		const theirs = await createCaller(db, other.session).loyalty.me();
		expect(theirs.pointsBalance).toBe(999);
		expect(
			theirs.transactions.every((entry) => entry.accountId !== f.account.id),
		).toBe(true);
	});
});

describe("loyalty router", () => {
	test("rules are public", async () => {
		const f = await fixture();
		const rules = await createCaller(db, null).loyalty.rules();
		expect(rules?.earnRatePointsPerHundred).toBe(1);
		expect(rules?.redeemValueMinorPerPoint).toBe(100);
		expect(rules?.minRedeemPoints).toBe(f.rule.minRedeemPoints);
	});

	test("staff lookup returns only profile identity and balance", async () => {
		const f = await fixture({ points: 42 });
		const rows = await createCaller(db, f.staff.session).loyalty.staffLookup({
			phone: "+254700000001",
		});

		expect(rows).toHaveLength(1);
		expect(Object.keys(rows[0] ?? {}).sort()).toEqual([
			"customerProfileId",
			"fullName",
			"phone",
			"pointsBalance",
		]);
		expect(rows[0]?.pointsBalance).toBe(42);

		await expect(
			createCaller(db, f.customer.session).loyalty.staffLookup({
				phone: "+254700000001",
			}),
		).rejects.toMatchObject({ code: "FORBIDDEN" });
	});

	test("sales.createPos passes loyaltyPoints through", async () => {
		const f = await fixture({ points: 100 });
		const sale = await createCaller(db, f.staff.session).sales.createPos({
			branchId: f.branch.id,
			idempotencyKey: `pos-router-${randomUUID()}`,
			items: [{ variantId: f.variant.id, quantity: 1 }],
			payments: [{ method: "CASH", amountMinor: 90_000 }],
			customerProfileId: f.profile.id,
			loyaltyPoints: 100,
		});

		expect(sale.status).toBe("COMPLETED");
		expect(sale.payments.some((payment) => payment.method === "LOYALTY")).toBe(
			true,
		);
	});
});
