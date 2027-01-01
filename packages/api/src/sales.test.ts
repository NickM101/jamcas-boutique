import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { createHmac, randomUUID } from "node:crypto";
import type { branchSettings } from "@jamcas-boutique/db/schema/branches";
import {
	categories,
	productImages,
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
} from "@jamcas-boutique/db/schema/loyalty";
import { notifications } from "@jamcas-boutique/db/schema/notifications";
import {
	reservationAllocations,
	reservationItems,
	reservationPayments,
	reservations,
} from "@jamcas-boutique/db/schema/reservations";
import {
	paymentEvents,
	payments,
	sales,
} from "@jamcas-boutique/db/schema/sales";
import { and, eq } from "drizzle-orm";
import {
	handlePaystackWebhook,
	MockPaymentProvider,
} from "./services/payments";
import {
	confirmPriorityPayment,
	createReservation,
} from "./services/reservations";
import {
	addPosPayment,
	cancelSale,
	completeSale,
	confirmOnlinePayment,
	createOnlineCheckout,
	createPosSale,
	expireOnlineSales,
	getSale,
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

/** Monday 2027-01-04; the default branch is closed on Sundays. */
const RESERVATION_START = new Date("2027-01-04T10:30:00+03:00");

type BranchFixtureOptions = {
	name?: string;
	stock?: number;
	priceOverrideMinor?: number | null;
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
				basePriceMinor: 100_000,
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
				priceOverrideMinor: options.priceOverrideMinor ?? null,
			})
			.returning(),
	);
	await db.insert(inventory).values({
		variantId: variant.id,
		branchId: branch.id,
		quantityOnHand: options.stock ?? 5,
		quantityReserved: 0,
	});

	const staff = await createStaff(db, {
		role: "SALES",
		branchId: branch.id,
	});

	return { branch, settings, category, product, variant, staff };
}

type Fixture = Awaited<ReturnType<typeof branchFixture>>;

async function inventoryRow(fixture: Fixture) {
	return one(
		await db
			.select()
			.from(inventory)
			.where(
				and(
					eq(inventory.variantId, fixture.variant.id),
					eq(inventory.branchId, fixture.branch.id),
				),
			),
	);
}

async function saleMovements(saleId: string) {
	return await db
		.select()
		.from(stockMovements)
		.where(
			and(
				eq(stockMovements.referenceType, "SALE"),
				eq(stockMovements.referenceId, saleId),
				eq(stockMovements.movementType, "SALE"),
			),
		);
}

function posInput(
	fixture: Fixture,
	overrides: Partial<Parameters<typeof createPosSale>[1]> = {},
): Parameters<typeof createPosSale>[1] {
	return {
		branchId: fixture.branch.id,
		idempotencyKey: `pos-${randomUUID()}`,
		items: [{ variantId: fixture.variant.id, quantity: 1 }],
		payments: [{ method: "CASH", amountMinor: 100_000 }],
		actorUserId: fixture.staff.userId,
		...overrides,
	};
}

function checkoutInput(
	fixture: Fixture,
	customerUserId: string,
	provider: MockPaymentProvider,
	quantity = 1,
): Parameters<typeof createOnlineCheckout>[1] {
	return {
		customerUserId,
		branchId: fixture.branch.id,
		items: [{ variantId: fixture.variant.id, quantity }],
		provider,
	};
}

function signPaystackBody(body: string, secret: string) {
	return createHmac("sha512", secret).update(body).digest("hex");
}

describe("POS sales", () => {
	test("snapshots prices, deducts stock, records payment and completes", async () => {
		const fixture = await branchFixture({ priceOverrideMinor: 120_000 });

		const sale = await createPosSale(
			db,
			posInput(fixture, {
				payments: [{ method: "MPESA", amountMinor: 120_000 }],
			}),
		);

		expect(sale.status).toBe("COMPLETED");
		expect(sale.channel).toBe("POS");
		expect(sale.subtotalMinor).toBe(120_000);
		expect(sale.totalMinor).toBe(120_000);
		expect(sale.amountPaidMinor).toBe(120_000);
		expect(sale.balanceDueMinor).toBe(0);
		expect(sale.items).toHaveLength(1);
		expect(sale.items[0]?.unitPriceMinor).toBe(120_000);
		expect(sale.items[0]?.skuSnapshot).toBe(fixture.variant.sku);
		expect(sale.items[0]?.productNameSnapshot).toBe("Aurora Maxi Dress");
		expect(sale.payments).toHaveLength(1);
		expect(sale.payments[0]?.status).toBe("SUCCEEDED");
		expect(sale.payments[0]?.method).toBe("MPESA");
		expect(sale.payments[0]?.provider).toBe("MANUAL");

		const stock = await inventoryRow(fixture);
		expect(stock.quantityOnHand).toBe(4);
		expect(stock.quantityReserved).toBe(0);

		const movements = await saleMovements(sale.id);
		expect(movements).toHaveLength(1);
		expect(movements[0]?.quantityDelta).toBe(-1);
	});

	test("rejects a quantity beyond available stock (reserved stock excluded)", async () => {
		const fixture = await branchFixture({ stock: 2 });
		await db
			.update(inventory)
			.set({ quantityReserved: 1 })
			.where(eq(inventory.variantId, fixture.variant.id));

		await expect(
			createPosSale(
				db,
				posInput(fixture, {
					items: [{ variantId: fixture.variant.id, quantity: 2 }],
				}),
			),
		).rejects.toThrow("Insufficient available stock");
	});

	test("is idempotent: a retry returns the same sale without double deduction", async () => {
		const fixture = await branchFixture();
		const input = posInput(fixture);

		const first = await createPosSale(db, input);
		const second = await createPosSale(db, input);

		expect(second.id).toBe(first.id);
		expect(second.payments).toHaveLength(1);

		const stock = await inventoryRow(fixture);
		expect(stock.quantityOnHand).toBe(4);
		expect(await saleMovements(first.id)).toHaveLength(1);
	});

	test("split payment leaves a balance, then settles without deducting stock again", async () => {
		const fixture = await branchFixture();

		const sale = await createPosSale(
			db,
			posInput(fixture, {
				payments: [{ method: "CASH", amountMinor: 40_000 }],
			}),
		);
		expect(sale.status).toBe("PENDING_PAYMENT");
		expect(sale.balanceDueMinor).toBe(60_000);
		expect((await inventoryRow(fixture)).quantityOnHand).toBe(4);

		const settled = await addPosPayment(db, {
			saleId: sale.id,
			method: "MPESA",
			amountMinor: 60_000,
			idempotencyKey: `balance-${randomUUID()}`,
			actorUserId: fixture.staff.userId,
		});

		expect(settled.status).toBe("COMPLETED");
		expect(settled.amountPaidMinor).toBe(100_000);
		expect(settled.balanceDueMinor).toBe(0);
		expect(settled.payments).toHaveLength(2);
		expect((await inventoryRow(fixture)).quantityOnHand).toBe(4);
		expect(await saleMovements(sale.id)).toHaveLength(1);
	});

	test("notifies a known customer when a balance payment is recorded", async () => {
		const fixture = await branchFixture();
		const customer = await createCustomer(db);
		const profile = one(
			await db
				.insert(customerProfiles)
				.values({ userId: customer.userId })
				.returning(),
		);

		const sale = await createPosSale(
			db,
			posInput(fixture, {
				customerProfileId: profile.id,
				payments: [{ method: "CASH", amountMinor: 40_000 }],
			}),
		);
		await addPosPayment(db, {
			saleId: sale.id,
			method: "MPESA",
			amountMinor: 60_000,
			idempotencyKey: `balance-${randomUUID()}`,
			actorUserId: fixture.staff.userId,
		});

		const rows = await db
			.select()
			.from(notifications)
			.where(
				and(
					eq(notifications.entityId, sale.id),
					eq(notifications.type, "PAYMENT_RECEIVED"),
				),
			);
		expect(rows).toHaveLength(1);
		expect(rows[0]?.recipientUserId).toBe(customer.userId);

		// A walk-in sale without a customer profile sends nothing.
		const walkIn = await createPosSale(
			db,
			posInput(fixture, {
				payments: [{ method: "CASH", amountMinor: 40_000 }],
			}),
		);
		await addPosPayment(db, {
			saleId: walkIn.id,
			method: "MPESA",
			amountMinor: 60_000,
			idempotencyKey: `balance-${randomUUID()}`,
			actorUserId: fixture.staff.userId,
		});
		const walkInRows = await db
			.select()
			.from(notifications)
			.where(eq(notifications.entityId, walkIn.id));
		expect(walkInRows).toHaveLength(0);
	});

	test("rejects overpayment on creation and on later payments", async () => {
		const fixture = await branchFixture();

		await expect(
			createPosSale(
				db,
				posInput(fixture, {
					payments: [{ method: "CASH", amountMinor: 100_001 }],
				}),
			),
		).rejects.toThrow("Payments exceed the sale total");

		const sale = await createPosSale(
			db,
			posInput(fixture, {
				payments: [{ method: "CASH", amountMinor: 40_000 }],
			}),
		);
		await expect(
			addPosPayment(db, {
				saleId: sale.id,
				method: "CASH",
				amountMinor: 60_001,
				idempotencyKey: `overpay-${randomUUID()}`,
				actorUserId: fixture.staff.userId,
			}),
		).rejects.toThrow("Payment would exceed the outstanding balance");
	});

	test("a retried balance payment is idempotent by key", async () => {
		const fixture = await branchFixture();
		const sale = await createPosSale(
			db,
			posInput(fixture, {
				payments: [{ method: "CASH", amountMinor: 40_000 }],
			}),
		);
		const input = {
			saleId: sale.id,
			method: "MPESA" as const,
			amountMinor: 60_000,
			idempotencyKey: `retry-${randomUUID()}`,
			actorUserId: fixture.staff.userId,
		};

		const first = await addPosPayment(db, input);
		const second = await addPosPayment(db, input);

		expect(first.status).toBe("COMPLETED");
		expect(second.id).toBe(first.id);
		expect(second.payments).toHaveLength(2);
	});

	test("cancelling an unpaid POS sale restores on-hand stock once", async () => {
		const fixture = await branchFixture();
		const sale = await createPosSale(
			db,
			posInput(fixture, {
				payments: [{ method: "CASH", amountMinor: 40_000 }],
			}),
		);
		expect((await inventoryRow(fixture)).quantityOnHand).toBe(4);

		await cancelSale(db, {
			saleId: sale.id,
			actorUserId: fixture.staff.userId,
			reason: "Customer changed their mind",
		});
		await cancelSale(db, {
			saleId: sale.id,
			actorUserId: fixture.staff.userId,
		});

		expect((await inventoryRow(fixture)).quantityOnHand).toBe(5);
		const restocks = await db
			.select()
			.from(stockMovements)
			.where(eq(stockMovements.reasonCode, "SALE_CANCELLED"));
		expect(restocks).toHaveLength(1);
	});
});

describe("discount authorization", () => {
	test("SALES staff cannot exceed the branch limit", async () => {
		const fixture = await branchFixture();

		await expect(
			createPosSale(
				db,
				posInput(fixture, {
					discountMinor: 10_001,
					discountReason: "Loyal customer",
					canExceedDiscountLimit: false,
					payments: [{ method: "CASH", amountMinor: 89_999 }],
				}),
			),
		).rejects.toThrow("Discount exceeds the branch limit of 10%");
	});

	test("OWNER/MANAGER may exceed the limit and the discount is snapshotted", async () => {
		const fixture = await branchFixture();

		const sale = await createPosSale(
			db,
			posInput(fixture, {
				discountMinor: 20_000,
				discountReason: "Seasonal promotion",
				canExceedDiscountLimit: true,
				payments: [{ method: "CASH", amountMinor: 80_000 }],
			}),
		);

		expect(sale.subtotalMinor).toBe(100_000);
		expect(sale.discountMinor).toBe(20_000);
		expect(sale.totalMinor).toBe(80_000);
		expect(sale.discountReason).toBe("Seasonal promotion");
	});

	test("requires a reason for every discount", async () => {
		const fixture = await branchFixture();

		await expect(
			createPosSale(
				db,
				posInput(fixture, {
					discountMinor: 5_000,
					payments: [{ method: "CASH", amountMinor: 95_000 }],
				}),
			),
		).rejects.toThrow("A reason is required for every discount");
	});
});

describe("online checkout", () => {
	test("holds reserved stock and rejects a second checkout for the last unit", async () => {
		const fixture = await branchFixture({ stock: 1 });
		const customer = await createCustomer(db);
		const provider = new MockPaymentProvider();

		const checkout = await createOnlineCheckout(
			db,
			checkoutInput(fixture, customer.userId, provider),
		);

		expect(checkout.sale.status).toBe("PENDING_PAYMENT");
		expect(checkout.sale.expiresAt).not.toBeNull();
		expect(checkout.authorizationUrl).toBeNull();

		const held = await inventoryRow(fixture);
		expect(held.quantityOnHand).toBe(1);
		expect(held.quantityReserved).toBe(1);

		await expect(
			createOnlineCheckout(
				db,
				checkoutInput(fixture, (await createCustomer(db)).userId, provider),
			),
		).rejects.toThrow("Insufficient available stock");
	});

	test("confirmation consumes the hold exactly once", async () => {
		const fixture = await branchFixture({ stock: 2 });
		const customer = await createCustomer(db);
		const provider = new MockPaymentProvider();
		const checkout = await createOnlineCheckout(
			db,
			checkoutInput(fixture, customer.userId, provider),
		);

		const first = await confirmOnlinePayment(db, {
			reference: checkout.reference,
			provider,
			eventId: "evt-once",
		});
		expect(first.outcome).toBe("CONFIRMED");
		expect(first.sale.status).toBe("PAID");

		const stock = await inventoryRow(fixture);
		expect(stock.quantityOnHand).toBe(1);
		expect(stock.quantityReserved).toBe(0);

		const second = await confirmOnlinePayment(db, {
			reference: checkout.reference,
			provider,
			eventId: "evt-once",
		});
		expect(second.outcome).toBe("ALREADY_CONFIRMED");

		const paymentRows = await db
			.select()
			.from(payments)
			.where(eq(payments.saleId, checkout.sale.id));
		expect(paymentRows).toHaveLength(1);
		expect(await saleMovements(checkout.sale.id)).toHaveLength(1);
	});

	test("completes a paid online sale at collection", async () => {
		const fixture = await branchFixture({ stock: 2 });
		const customer = await createCustomer(db);
		const provider = new MockPaymentProvider();
		const checkout = await createOnlineCheckout(
			db,
			checkoutInput(fixture, customer.userId, provider),
		);
		const paid = await confirmOnlinePayment(db, {
			reference: checkout.reference,
			provider,
		});
		expect(paid.sale.status).toBe("PAID");

		const completed = await completeSale(db, {
			saleId: checkout.sale.id,
			actorUserId: fixture.staff.userId,
		});
		expect(completed.status).toBe("COMPLETED");
		expect(completed.completedAt).not.toBeNull();

		const again = await completeSale(db, {
			saleId: checkout.sale.id,
			actorUserId: fixture.staff.userId,
		});
		expect(again.status).toBe("COMPLETED");
	});

	test("notifies customer and branch staff once when an online sale is paid and completed", async () => {
		const fixture = await branchFixture({ stock: 2 });
		const owner = await createStaff(db, { role: "OWNER", branchId: null });
		const customer = await createCustomer(db);
		const provider = new MockPaymentProvider();
		const checkout = await createOnlineCheckout(
			db,
			checkoutInput(fixture, customer.userId, provider),
		);

		await confirmOnlinePayment(db, {
			reference: checkout.reference,
			provider,
			eventId: "evt-notify",
		});
		// A retried callback must not duplicate the notices.
		await confirmOnlinePayment(db, {
			reference: checkout.reference,
			provider,
			eventId: "evt-notify",
		});

		const rows = await db
			.select()
			.from(notifications)
			.where(eq(notifications.entityId, checkout.sale.id));
		const paid = rows.filter((row) => row.type === "SALE_PAID");
		expect(paid).toHaveLength(1);
		expect(paid[0]?.recipientUserId).toBe(customer.userId);
		expect(
			rows
				.filter((row) => row.type === "STAFF_NEW_ONLINE_SALE")
				.map((row) => row.recipientUserId)
				.sort(),
		).toEqual([fixture.staff.userId, owner.userId].sort());

		await completeSale(db, {
			saleId: checkout.sale.id,
			actorUserId: fixture.staff.userId,
		});
		await completeSale(db, {
			saleId: checkout.sale.id,
			actorUserId: fixture.staff.userId,
		});

		const completed = await db
			.select()
			.from(notifications)
			.where(
				and(
					eq(notifications.entityId, checkout.sale.id),
					eq(notifications.type, "SALE_COMPLETED"),
				),
			);
		expect(completed).toHaveLength(1);
		expect(completed[0]?.recipientUserId).toBe(customer.userId);
	});

	test("rejects a verified amount that does not match the sale total", async () => {
		const fixture = await branchFixture();
		const customer = await createCustomer(db);
		const provider = new MockPaymentProvider();
		const checkout = await createOnlineCheckout(
			db,
			checkoutInput(fixture, customer.userId, provider),
		);
		provider.setAmount(checkout.reference, 99_999);

		await expect(
			confirmOnlinePayment(db, {
				reference: checkout.reference,
				provider,
			}),
		).rejects.toThrow("Payment amount does not match the sale total");
	});

	test("expiry releases the hold and a late confirmation is ignored", async () => {
		const fixture = await branchFixture();
		const customer = await createCustomer(db);
		const provider = new MockPaymentProvider();
		const checkout = await createOnlineCheckout(
			db,
			checkoutInput(fixture, customer.userId, provider),
		);

		const result = await expireOnlineSales(db, {
			now: new Date(Date.now() + 31 * 60_000),
		});
		expect(result.expired).toBe(1);

		const stock = await inventoryRow(fixture);
		expect(stock.quantityOnHand).toBe(5);
		expect(stock.quantityReserved).toBe(0);

		const [expired] = await db
			.select()
			.from(sales)
			.where(eq(sales.id, checkout.sale.id));
		expect(expired?.status).toBe("EXPIRED");

		const confirmation = await confirmOnlinePayment(db, {
			reference: checkout.reference,
			provider,
		});
		expect(confirmation.outcome).toBe("IGNORED");
		expect(
			await db
				.select()
				.from(payments)
				.where(eq(payments.saleId, checkout.sale.id)),
		).toHaveLength(0);

		// A second expiry run finds nothing to release.
		const second = await expireOnlineSales(db, {
			now: new Date(Date.now() + 31 * 60_000),
		});
		expect(second.expired).toBe(0);
	});

	test("cancellation releases the hold exactly once", async () => {
		const fixture = await branchFixture();
		const customer = await createCustomer(db);
		const provider = new MockPaymentProvider();
		const checkout = await createOnlineCheckout(
			db,
			checkoutInput(fixture, customer.userId, provider),
		);

		const first = await cancelSale(db, {
			saleId: checkout.sale.id,
			actorUserId: customer.userId,
		});
		expect(first.status).toBe("CANCELLED");
		expect(first.alreadyCancelled).toBe(false);

		const second = await cancelSale(db, {
			saleId: checkout.sale.id,
			actorUserId: customer.userId,
		});
		expect(second.alreadyCancelled).toBe(true);

		const stock = await inventoryRow(fixture);
		expect(stock.quantityOnHand).toBe(5);
		expect(stock.quantityReserved).toBe(0);

		const confirmation = await confirmOnlinePayment(db, {
			reference: checkout.reference,
			provider,
		});
		expect(confirmation.outcome).toBe("IGNORED");
	});
});

describe("Paystack webhook", () => {
	const secret = "webhook-test-secret";

	test("rejects an invalid signature without recording the event", async () => {
		const rawBody = JSON.stringify({
			event: "charge.success",
			data: { id: 1, reference: "SALE-UNKNOWN" },
		});

		await expect(
			handlePaystackWebhook(db, {
				rawBody,
				signature: "00".repeat(64),
				secretKey: secret,
			}),
		).rejects.toThrow("Invalid Paystack signature");

		expect(await db.select().from(paymentEvents)).toHaveLength(0);
	});

	test("deduplicates by provider event id", async () => {
		const fixture = await branchFixture();
		const customer = await createCustomer(db);
		const provider = new MockPaymentProvider();
		const checkout = await createOnlineCheckout(
			db,
			checkoutInput(fixture, customer.userId, provider),
		);

		const rawBody = JSON.stringify({
			event: "charge.success",
			data: { id: 987_654, reference: checkout.reference },
		});
		const signature = signPaystackBody(rawBody, secret);

		const first = await handlePaystackWebhook(db, {
			rawBody,
			signature,
			secretKey: secret,
			provider,
		});
		expect(first).toMatchObject({ duplicate: false, state: "PROCESSED" });

		const second = await handlePaystackWebhook(db, {
			rawBody,
			signature,
			secretKey: secret,
			provider,
		});
		expect(second.duplicate).toBe(true);

		expect(await db.select().from(paymentEvents)).toHaveLength(1);
		expect(
			await db
				.select()
				.from(payments)
				.where(eq(payments.saleId, checkout.sale.id)),
		).toHaveLength(1);
	});
});

describe("reservation conversion", () => {
	test("consumes allocations without double-decrementing reserved stock", async () => {
		const fixture = await branchFixture({ stock: 5 });
		const customer = await createCustomer(db);

		const reservation = await createReservation(db, {
			customerUserId: customer.userId,
			branchId: fixture.branch.id,
			startAt: RESERVATION_START,
			items: [{ variantId: fixture.variant.id, quantity: 2 }],
		});

		const held = await inventoryRow(fixture);
		expect(held.quantityReserved).toBe(2);

		const sale = await createPosSale(
			db,
			posInput(fixture, {
				items: [{ variantId: fixture.variant.id, quantity: 2 }],
				payments: [{ method: "CASH", amountMinor: 200_000 }],
				reservationId: reservation.id,
			}),
		);

		expect(sale.status).toBe("COMPLETED");

		const stock = await inventoryRow(fixture);
		expect(stock.quantityOnHand).toBe(3);
		expect(stock.quantityReserved).toBe(0);

		const [converted] = await db
			.select()
			.from(reservations)
			.where(eq(reservations.id, reservation.id));
		expect(converted?.status).toBe("COMPLETED");

		const items = await db
			.select()
			.from(reservationItems)
			.where(eq(reservationItems.reservationId, reservation.id));
		expect(items.every((item) => item.status === "CONSUMED")).toBe(true);

		const allocations = await db
			.select()
			.from(reservationAllocations)
			.where(eq(reservationAllocations.reservationItemId, items[0]?.id ?? ""));
		expect(allocations.every((allocation) => allocation.releasedAt)).toBe(true);

		expect(await saleMovements(sale.id)).toHaveLength(1);
	});

	test("credits a paid priority fee at the fitting sale exactly once", async () => {
		const fixture = await branchFixture({ stock: 5 });
		const customer = await createCustomer(db);
		const reservation = await createReservation(db, {
			customerUserId: customer.userId,
			branchId: fixture.branch.id,
			startAt: RESERVATION_START,
			items: [{ variantId: fixture.variant.id, quantity: 1 }],
			priority: true,
		});
		await confirmPriorityPayment(db, { reference: reservation.reference });

		const profile = one(
			await db
				.select()
				.from(customerProfiles)
				.where(eq(customerProfiles.userId, customer.userId)),
		);
		const input = posInput(fixture, {
			items: [{ variantId: fixture.variant.id, quantity: 1 }],
			payments: [{ method: "CASH", amountMinor: 80_000 }],
			reservationId: reservation.id,
			customerProfileId: profile.id,
		});

		// The fee is tender: cash may only cover the total minus the credit.
		await expect(
			createPosSale(db, {
				...input,
				idempotencyKey: `over-${randomUUID()}`,
				payments: [{ method: "CASH", amountMinor: 100_000 }],
			}),
		).rejects.toThrow("Payments exceed the sale total");

		const sale = await createPosSale(db, input);
		expect(sale.status).toBe("COMPLETED");
		expect(sale.totalMinor).toBe(100_000);
		expect(sale.priorityCreditMinor).toBe(20_000);
		expect(sale.amountPaidMinor).toBe(100_000);
		expect(sale.balanceDueMinor).toBe(0);
		expect(sale.payments).toHaveLength(1);

		const priorityPayment = one(
			await db
				.select()
				.from(reservationPayments)
				.where(eq(reservationPayments.reservationId, reservation.id)),
		);
		expect(priorityPayment.status).toBe("CREDITED");
		expect(priorityPayment.creditedAt).not.toBeNull();
		const converted = one(
			await db
				.select()
				.from(reservations)
				.where(eq(reservations.id, reservation.id)),
		);
		expect(converted.priorityFeeStatus).toBe("CREDITED");

		// Retrying the same request returns the stored sale without a second
		// credit or a second reservation payment.
		const retry = await createPosSale(db, input);
		expect(retry.id).toBe(sale.id);
		expect(retry.priorityCreditMinor).toBe(20_000);
		const afterRetry = one(
			await db
				.select()
				.from(reservationPayments)
				.where(eq(reservationPayments.reservationId, reservation.id)),
		);
		expect(afterRetry.status).toBe("CREDITED");
	});

	test("caps the priority credit at the sale total", async () => {
		const fixture = await branchFixture({ priceOverrideMinor: 10_000 });
		const customer = await createCustomer(db);
		const reservation = await createReservation(db, {
			customerUserId: customer.userId,
			branchId: fixture.branch.id,
			startAt: RESERVATION_START,
			items: [{ variantId: fixture.variant.id, quantity: 1 }],
			priority: true,
		});
		await confirmPriorityPayment(db, { reference: reservation.reference });
		const profile = one(
			await db
				.select()
				.from(customerProfiles)
				.where(eq(customerProfiles.userId, customer.userId)),
		);

		const sale = await createPosSale(
			db,
			posInput(fixture, {
				items: [{ variantId: fixture.variant.id, quantity: 1 }],
				payments: [],
				reservationId: reservation.id,
				customerProfileId: profile.id,
			}),
		);

		expect(sale.totalMinor).toBe(10_000);
		expect(sale.priorityCreditMinor).toBe(10_000);
		expect(sale.amountPaidMinor).toBe(10_000);
		expect(sale.status).toBe("COMPLETED");
	});

	test("does not earn loyalty points on the priority credit", async () => {
		const fixture = await branchFixture();
		await db.insert(loyaltyRules).values({
			effectiveFrom: new Date("2020-01-01T00:00:00Z"),
			earnRatePointsPerHundred: 1,
			redeemValueMinorPerPoint: 100,
		});
		const customer = await createCustomer(db);
		const reservation = await createReservation(db, {
			customerUserId: customer.userId,
			branchId: fixture.branch.id,
			startAt: RESERVATION_START,
			items: [{ variantId: fixture.variant.id, quantity: 1 }],
			priority: true,
		});
		await confirmPriorityPayment(db, { reference: reservation.reference });
		const profile = one(
			await db
				.select()
				.from(customerProfiles)
				.where(eq(customerProfiles.userId, customer.userId)),
		);

		const sale = await createPosSale(
			db,
			posInput(fixture, {
				items: [{ variantId: fixture.variant.id, quantity: 1 }],
				payments: [{ method: "CASH", amountMinor: 80_000 }],
				reservationId: reservation.id,
				customerProfileId: profile.id,
			}),
		);
		expect(sale.status).toBe("COMPLETED");

		const account = one(
			await db
				.select()
				.from(loyaltyAccounts)
				.where(eq(loyaltyAccounts.customerProfileId, profile.id)),
		);
		// KES 800 eligible (total 1000 minus the KES 200 credit) = 8 points,
		// not 10.
		expect(account.pointsBalance).toBe(8);
	});
});

describe("authorization", () => {
	test("SALES cannot sell at another branch", async () => {
		const fixture = await branchFixture();
		const other = await branchFixture({ name: "Chuka Annex" });
		const caller = createCaller(db, fixture.staff.session);

		await expect(
			caller.sales.createPos({
				branchId: other.branch.id,
				idempotencyKey: `cross-${randomUUID()}`,
				items: [{ variantId: other.variant.id, quantity: 1 }],
				payments: [{ method: "CASH", amountMinor: 100_000 }],
			}),
		).rejects.toThrow("permission");
	});

	test("a customer cannot read another customer's sale", async () => {
		const fixture = await branchFixture();
		const owner = await createCustomer(db);
		const other = await createCustomer(db);
		const provider = new MockPaymentProvider();
		const checkout = await createOnlineCheckout(
			db,
			checkoutInput(fixture, owner.userId, provider),
		);

		const ownerCaller = createCaller(db, owner.session);
		const ownSale = await ownerCaller.sales.get({
			saleId: checkout.sale.id,
		});
		expect(ownSale.id).toBe(checkout.sale.id);

		const otherCaller = createCaller(db, other.session);
		await expect(
			otherCaller.sales.get({ saleId: checkout.sale.id }),
		).rejects.toThrow("permission");
	});

	test("a customer's checkout requires a session", async () => {
		const fixture = await branchFixture();
		const caller = createCaller(db, null);

		await expect(
			caller.sales.checkout({
				branchId: fixture.branch.id,
				items: [{ variantId: fixture.variant.id, quantity: 1 }],
			}),
		).rejects.toThrow("Authentication required");
	});

	test("sale detail carries the product slug and primary image per item", async () => {
		const fixture = await branchFixture();
		await db.insert(productImages).values([
			{
				productId: fixture.product.id,
				publicId: `img-${randomUUID()}`,
				secureUrl: "https://example.test/first.jpg",
				altText: "First",
				sortOrder: 0,
				isPrimary: false,
			},
			{
				productId: fixture.product.id,
				publicId: `img-${randomUUID()}`,
				secureUrl: "https://example.test/primary.jpg",
				altText: "Primary",
				sortOrder: 1,
				isPrimary: true,
			},
		]);

		const sale = await createPosSale(db, posInput(fixture));
		const detail = await getSale(db, sale.id);
		expect(detail.items).toHaveLength(1);
		expect(detail.items[0]?.productSlug).toBe(fixture.product.slug);
		expect(detail.items[0]?.image).toEqual({
			secureUrl: "https://example.test/primary.jpg",
			altText: "Primary",
		});

		const bare = await branchFixture();
		const bareSale = await createPosSale(db, posInput(bare));
		const bareDetail = await getSale(db, bareSale.id);
		expect(bareDetail.items[0]?.image).toBeNull();
		expect(bareDetail.items[0]?.productSlug).toBe(bare.product.slug);
	});
});
