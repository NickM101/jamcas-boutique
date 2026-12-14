import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { randomUUID } from "node:crypto";
import {
	categories,
	occasions,
	productOccasions,
	products,
	productVariants,
} from "@jamcas-boutique/db/schema/catalogue";
import { customerProfiles } from "@jamcas-boutique/db/schema/customers";
import {
	customerEvents,
	productRecommendations,
	recommendationRuns,
} from "@jamcas-boutique/db/schema/engagement";
import { inventory } from "@jamcas-boutique/db/schema/inventory";
import { and, asc, eq } from "drizzle-orm";

import {
	ALGORITHM_VERSION,
	cleanupEvents,
	cleanupRecommendationRuns,
	getRecommendations,
	recordForProfile,
} from "./services/engagement";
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

async function expectTrpcError(run: () => Promise<unknown>, code: string) {
	try {
		await run();
	} catch (error) {
		expect((error as { code?: string }).code).toBe(code);
		return;
	}
	throw new Error(`Expected a ${code} error`);
}

async function fixture() {
	const branch = await createBranch(db, "Chuka Main");
	await createBranchSettings(db, branch.id);
	const category = one(
		await db
			.insert(categories)
			.values({ name: "Dresses", slug: `dresses-${randomUUID()}` })
			.returning(),
	);
	const occasion = one(
		await db
			.insert(occasions)
			.values({ name: "Wedding", slug: `wedding-${randomUUID()}` })
			.returning(),
	);
	return { branch, category, occasion };
}

type Fixture = Awaited<ReturnType<typeof fixture>>;

async function createProduct(
	f: Fixture,
	options: {
		name?: string;
		stock?: number;
		active?: boolean;
		priceMinor?: number;
		linkOccasion?: boolean;
	} = {},
) {
	const product = one(
		await db
			.insert(products)
			.values({
				styleNumber: `JB-${randomUUID().slice(0, 8)}`,
				slug: `p-${randomUUID().slice(0, 8)}`,
				name: options.name ?? `Product ${randomUUID().slice(0, 6)}`,
				categoryId: f.category.id,
				basePriceMinor: options.priceMinor ?? 100_000,
				active: options.active ?? true,
			})
			.returning(),
	);
	const variant = one(
		await db
			.insert(productVariants)
			.values({
				productId: product.id,
				sku: `SKU-${randomUUID().slice(0, 8)}`,
			})
			.returning(),
	);
	await db.insert(inventory).values({
		variantId: variant.id,
		branchId: f.branch.id,
		quantityOnHand: options.stock ?? 5,
	});
	if (options.linkOccasion !== false) {
		await db
			.insert(productOccasions)
			.values({ productId: product.id, occasionId: f.occasion.id });
	}
	return { product, variant };
}

/** A signed-in customer whose profile already exists, so runs can persist. */
async function createCustomerWithProfile() {
	const customer = await createCustomer(db);
	await db.insert(customerProfiles).values({ userId: customer.userId });
	return customer;
}

async function profileIdFor(userId: string) {
	const [profile] = await db
		.select({ id: customerProfiles.id })
		.from(customerProfiles)
		.where(eq(customerProfiles.userId, userId));
	if (!profile) {
		throw new Error("Customer profile not found");
	}
	return profile.id;
}

describe("engagement events and consent", () => {
	test("records events for opted-in customers and normalises search terms", async () => {
		const f = await fixture();
		const { product } = await createProduct(f);
		const customer = await createCustomer(db);
		const caller = createCaller(db, customer.session);

		expect(await caller.engagement.consent()).toEqual({ optOut: false });

		const view = await caller.engagement.record({
			eventType: "PRODUCT_VIEW",
			productId: product.id,
		});
		expect(view.recorded).toBe(true);

		const search = await caller.engagement.record({
			eventType: "PRODUCT_SEARCH",
			searchTerm: "  Red   DRESS ",
		});
		expect(search.recorded).toBe(true);

		const events = await db
			.select()
			.from(customerEvents)
			.orderBy(asc(customerEvents.createdAt));
		expect(events).toHaveLength(2);
		expect(
			events.find((event) => event.eventType === "PRODUCT_SEARCH")?.searchTerm,
		).toBe("red dress");
	});

	test("rejects unknown entity ids and unrecordable event types", async () => {
		const customer = await createCustomer(db);
		const caller = createCaller(db, customer.session);

		await expectTrpcError(
			() =>
				caller.engagement.record({
					eventType: "PRODUCT_VIEW",
					productId: "00000000-0000-4000-8000-000000000000",
				}),
			"NOT_FOUND",
		);

		// Reservation/sale events are server-side only.
		await expectTrpcError(
			() =>
				caller.engagement.record({
					eventType: "RESERVATION_CREATED" as never,
				}),
			"BAD_REQUEST",
		);
	});

	test("opting out deletes existing events, blocks new ones and opting back in resumes", async () => {
		const f = await fixture();
		const { product } = await createProduct(f);
		const customer = await createCustomer(db);
		const caller = createCaller(db, customer.session);

		await caller.engagement.record({
			eventType: "PRODUCT_VIEW",
			productId: product.id,
		});

		expect(await caller.engagement.setConsent({ optOut: true })).toEqual({
			optOut: true,
		});
		expect(await db.select().from(customerEvents)).toHaveLength(0);

		expect(
			await caller.engagement.record({
				eventType: "PRODUCT_VIEW",
				productId: product.id,
			}),
		).toEqual({ recorded: false, reason: "OPTED_OUT" });
		expect(await db.select().from(customerEvents)).toHaveLength(0);

		await caller.engagement.setConsent({ optOut: false });
		expect(
			await caller.engagement.record({
				eventType: "PRODUCT_VIEW",
				productId: product.id,
			}),
		).toEqual({ recorded: true });
		expect(await db.select().from(customerEvents)).toHaveLength(1);
	});

	test("cleanup deletes only events older than the retention window", async () => {
		const customer = await createCustomer(db);
		const caller = createCaller(db, customer.session);
		await caller.engagement.record({ eventType: "PRODUCT_VIEW" });
		const customerProfileId = await profileIdFor(customer.userId);

		const now = new Date();
		await db.insert(customerEvents).values({
			customerProfileId,
			eventType: "PRODUCT_VIEW",
			createdAt: new Date(now.getTime() - 91 * 86_400_000),
		});
		await db.insert(customerEvents).values({
			customerProfileId,
			eventType: "PRODUCT_VIEW",
			createdAt: new Date(now.getTime() - 89 * 86_400_000),
		});

		expect(await cleanupEvents(db, { now })).toBe(1);
		const remaining = await db.select().from(customerEvents);
		expect(remaining).toHaveLength(2);
	});
});

describe("recommendations", () => {
	test("require authentication", async () => {
		await expectTrpcError(
			() => createCaller(db, null).engagement.recommendations({}),
			"UNAUTHORIZED",
		);
	});

	test("exclude inactive and out-of-stock products and include a reason", async () => {
		const f = await fixture();
		const available = await createProduct(f, { name: "Available Dress" });
		await createProduct(f, { name: "Inactive Dress", active: false });
		await createProduct(f, { name: "Sold Out Dress", stock: 0 });
		const customer = await createCustomer(db);

		const recommendations = await createCaller(
			db,
			customer.session,
		).engagement.recommendations({});

		expect(recommendations.map((row) => row.productId)).toEqual([
			available.product.id,
		]);
		expect(recommendations[0]?.reason).toBe("Popular right now");
		expect(recommendations[0]?.styleNumber).toBe(available.product.styleNumber);
	});

	test("use occasion, view and reservation signals with explainable reasons", async () => {
		const f = await fixture();
		const wedding = await createProduct(f, { name: "Wedding Gown" });
		const viewed = await createProduct(f, {
			name: "Viewed Jacket",
			linkOccasion: false,
		});
		const reserved = await createProduct(f, {
			name: "Reserved Suit",
			linkOccasion: false,
		});
		const customer = await createCustomer(db);
		const caller = createCaller(db, customer.session);

		await caller.engagement.record({
			eventType: "OCCASION_VIEW",
			occasionId: f.occasion.id,
		});
		await caller.engagement.record({
			eventType: "PRODUCT_VIEW",
			productId: viewed.product.id,
		});
		await caller.reservations.create({
			branchId: f.branch.id,
			startAt: new Date("2027-01-04T10:30:00+03:00").toISOString(),
			items: [{ variantId: reserved.variant.id, quantity: 1 }],
		});

		const reservationEvents = await db
			.select()
			.from(customerEvents)
			.where(eq(customerEvents.eventType, "RESERVATION_CREATED"));
		expect(reservationEvents).toHaveLength(1);

		const recommendations = await caller.engagement.recommendations({
			limit: 10,
		});
		const byProduct = new Map(
			recommendations.map((row) => [row.productId, row.reason]),
		);
		expect(byProduct.get(wedding.product.id)).toBe(
			"Because you browsed Wedding styles",
		);
		expect(byProduct.get(viewed.product.id)).toBe(
			"Because you viewed this style",
		);
		expect(byProduct.get(reserved.product.id)).toBe("You reserved this style");
	});

	test("record SALE_COMPLETED and exclude the purchased product", async () => {
		const f = await fixture();
		const { product, variant } = await createProduct(f, {
			priceMinor: 100_000,
		});
		const customer = await createCustomer(db);
		const profile = one(
			await db
				.insert(customerProfiles)
				.values({ userId: customer.userId })
				.returning(),
		);
		const staff = await createStaff(db, {
			role: "SALES",
			branchId: f.branch.id,
		});

		const input = {
			branchId: f.branch.id,
			idempotencyKey: `idem-${randomUUID()}`,
			items: [{ variantId: variant.id, quantity: 1 }],
			payments: [{ method: "CASH" as const, amountMinor: 100_000 }],
			customerProfileId: profile.id,
			actorUserId: staff.userId,
		};
		const sale = await createPosSale(db, input);
		expect(sale.status).toBe("COMPLETED");

		// A retried checkout returns the stored sale and must not duplicate
		// the engagement event.
		const retry = await createPosSale(db, input);
		expect(retry.id).toBe(sale.id);

		const saleEvents = await db
			.select()
			.from(customerEvents)
			.where(
				and(
					eq(customerEvents.customerProfileId, profile.id),
					eq(customerEvents.eventType, "SALE_COMPLETED"),
				),
			);
		expect(saleEvents).toHaveLength(1);

		const recommendations = await getRecommendations(db, {
			userId: customer.userId,
		});
		expect(recommendations.map((row) => row.productId)).not.toContain(
			product.id,
		);
	});

	test("do not change when the customer adds measurements", async () => {
		const f = await fixture();
		const { product } = await createProduct(f, { name: "Only Dress" });
		const customer = await createCustomer(db);
		const caller = createCaller(db, customer.session);

		const before = await caller.engagement.recommendations({});
		expect(before[0]?.productId).toBe(product.id);

		await caller.measurements.create({ bustCm: 90, waistCm: 70 });

		expect(await caller.engagement.recommendations({})).toEqual(before);
	});
});

describe("recommendation runs", () => {
	test("computes once, persists the ranked rows and reuses the run", async () => {
		const f = await fixture();
		await createProduct(f, { name: "Cached Dress" });
		const customer = await createCustomerWithProfile();
		const caller = createCaller(db, customer.session);

		const first = await caller.engagement.recommendations({});
		expect(first).toHaveLength(1);

		const runs = await db.select().from(recommendationRuns);
		expect(runs).toHaveLength(1);
		expect(runs[0]?.algorithmVersion).toBe(ALGORITHM_VERSION);

		const stored = await db
			.select()
			.from(productRecommendations)
			.orderBy(asc(productRecommendations.rank));
		expect(stored.map((row) => row.rank)).toEqual([1]);
		expect(stored.map((row) => row.reason)).toEqual(
			first.map((row) => row.reason),
		);

		const second = await caller.engagement.recommendations({});
		expect(second).toEqual(first);
		const runsAfter = await db.select().from(recommendationRuns);
		expect(runsAfter).toHaveLength(1);
		expect(runsAfter[0]?.id).toBe(runs[0]?.id);
	});

	test("recomputes when the persisted run has expired", async () => {
		const f = await fixture();
		await createProduct(f, { name: "Expiring Dress" });
		const customer = await createCustomerWithProfile();
		const caller = createCaller(db, customer.session);

		const first = await caller.engagement.recommendations({});
		const [run] = await db.select().from(recommendationRuns);
		if (!run) throw new Error("Expected a recommendation run");
		await db
			.update(recommendationRuns)
			.set({
				generatedAt: new Date(Date.now() - 2000),
				expiresAt: new Date(Date.now() - 1000),
			})
			.where(eq(recommendationRuns.id, run.id));

		const second = await caller.engagement.recommendations({});
		expect(second).toEqual(first);
		const runs = await db.select().from(recommendationRuns);
		expect(runs).toHaveLength(2);
		expect(runs.some((row) => row.id !== run.id)).toBe(true);
	});

	test("a new engagement event invalidates the cached run", async () => {
		const f = await fixture();
		const { product } = await createProduct(f, { name: "Viewed Dress" });
		const customer = await createCustomerWithProfile();
		const caller = createCaller(db, customer.session);

		await caller.engagement.recommendations({});
		expect(await db.select().from(recommendationRuns)).toHaveLength(1);

		await caller.engagement.record({
			eventType: "PRODUCT_VIEW",
			productId: product.id,
		});
		expect(await db.select().from(recommendationRuns)).toHaveLength(0);
		expect(await db.select().from(productRecommendations)).toHaveLength(0);

		await caller.engagement.recommendations({});
		expect(await db.select().from(recommendationRuns)).toHaveLength(1);
	});

	test("a different algorithm version forces a recompute", async () => {
		const f = await fixture();
		await createProduct(f, { name: "Versioned Dress" });
		const customer = await createCustomerWithProfile();
		const caller = createCaller(db, customer.session);

		const first = await caller.engagement.recommendations({});
		const [run] = await db.select().from(recommendationRuns);
		if (!run) throw new Error("Expected a recommendation run");
		await db
			.update(recommendationRuns)
			.set({ algorithmVersion: "recommendations-old" })
			.where(eq(recommendationRuns.id, run.id));

		const second = await caller.engagement.recommendations({});
		expect(second).toEqual(first);
		expect(await db.select().from(recommendationRuns)).toHaveLength(2);
	});

	test("cleanup deletes only expired runs and cascades their rows", async () => {
		const f = await fixture();
		await createProduct(f, { name: "Cleanup Dress" });
		const customer = await createCustomerWithProfile();
		const caller = createCaller(db, customer.session);

		await caller.engagement.recommendations({});
		const [expired] = await db.select().from(recommendationRuns);
		if (!expired) throw new Error("Expected a recommendation run");
		await db
			.update(recommendationRuns)
			.set({
				generatedAt: new Date(Date.now() - 2000),
				expiresAt: new Date(Date.now() - 1000),
			})
			.where(eq(recommendationRuns.id, expired.id));
		await caller.engagement.recommendations({});

		expect(await db.select().from(recommendationRuns)).toHaveLength(2);
		const expiredRows = await db
			.select()
			.from(productRecommendations)
			.where(eq(productRecommendations.runId, expired.id));
		expect(expiredRows.length).toBeGreaterThan(0);

		expect(await cleanupRecommendationRuns(db, { now: new Date() })).toBe(1);

		const remaining = await db.select().from(recommendationRuns);
		expect(remaining).toHaveLength(1);
		expect(remaining[0]?.id).not.toBe(expired.id);
		const remainingRows = await db.select().from(productRecommendations);
		expect(remainingRows.length).toBeGreaterThan(0);
		expect(remainingRows.every((row) => row.runId === remaining[0]?.id)).toBe(
			true,
		);
	});

	test("recomputes a zero-row run when stock returns", async () => {
		const f = await fixture();
		const { product, variant } = await createProduct(f, {
			name: "Sold Out Dress",
			stock: 0,
		});
		const customer = await createCustomerWithProfile();
		const caller = createCaller(db, customer.session);

		expect(await caller.engagement.recommendations({})).toEqual([]);
		expect(await db.select().from(recommendationRuns)).toHaveLength(1);
		expect(await db.select().from(productRecommendations)).toHaveLength(0);

		await db
			.update(inventory)
			.set({ quantityOnHand: 5 })
			.where(eq(inventory.variantId, variant.id));

		const recommendations = await caller.engagement.recommendations({});
		expect(recommendations.map((row) => row.productId)).toEqual([product.id]);
		expect(await db.select().from(recommendationRuns)).toHaveLength(1);
		expect(await db.select().from(productRecommendations)).toHaveLength(1);
	});

	test("reservation events and consent changes invalidate cached runs", async () => {
		const f = await fixture();
		await createProduct(f, { name: "Event Dress" });
		const customer = await createCustomerWithProfile();
		const caller = createCaller(db, customer.session);

		await caller.engagement.recommendations({});
		expect(await db.select().from(recommendationRuns)).toHaveLength(1);

		const profileId = await profileIdFor(customer.userId);
		expect(
			await recordForProfile(db, {
				customerProfileId: profileId,
				eventType: "RESERVATION_CREATED",
			}),
		).toBe(true);
		expect(await db.select().from(recommendationRuns)).toHaveLength(0);

		await caller.engagement.recommendations({});
		expect(await db.select().from(recommendationRuns)).toHaveLength(1);

		await caller.engagement.setConsent({ optOut: true });
		expect(await db.select().from(recommendationRuns)).toHaveLength(0);
	});

	test("returns the stored reason verbatim on a cache hit", async () => {
		const f = await fixture();
		const { product, variant } = await createProduct(f, {
			name: "Reason Dress",
		});
		const customer = await createCustomer(db);
		const caller = createCaller(db, customer.session);

		await caller.engagement.record({
			eventType: "PRODUCT_VIEW",
			productId: product.id,
		});
		const first = await caller.engagement.recommendations({});
		expect(first[0]?.reason).toBe("Because you viewed this style");

		// A fresh computation would drop the product; the cached run must not.
		await db
			.update(inventory)
			.set({ quantityOnHand: 0 })
			.where(eq(inventory.variantId, variant.id));

		const second = await caller.engagement.recommendations({});
		expect(second).toEqual(first);
		expect(second[0]?.reason).toBe("Because you viewed this style");
	});
});
