import "varlock/auto-load";

import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { and, count, eq, sql } from "drizzle-orm";

import { ENV } from "./env";
import { createDb } from "./index";
import { auditLogs } from "./schema/audit";
import { user } from "./schema/auth";
import { branches, branchSettings, userRoles } from "./schema/branches";
import {
	categories,
	occasions,
	productImages,
	productOccasions,
	products,
	productVariants,
} from "./schema/catalogue";
import {
	customerMeasurementProfiles,
	customerProfiles,
} from "./schema/customers";
import {
	customerEvents,
	productRecommendations,
	recommendationRuns,
} from "./schema/engagement";
import {
	inventory,
	stockMovements,
	stockTransferItems,
	stockTransfers,
} from "./schema/inventory";
import {
	loyaltyAccounts,
	loyaltyRules,
	loyaltyTransactions,
} from "./schema/loyalty";
import { notifications } from "./schema/notifications";
import {
	appointments,
	reservationAllocations,
	reservationItems,
	reservationPayments,
	reservationStatusHistory,
	reservations,
} from "./schema/reservations";
import {
	refunds,
	returnItems,
	returnStatusHistory,
	returns,
} from "./schema/returns";
import {
	paymentEvents,
	payments,
	saleItems,
	saleStatusHistory,
	sales,
} from "./schema/sales";
import {
	garmentUnits,
	returnItemUnits,
	saleItemUnits,
	stockTransferItemUnits,
} from "./schema/units";
import { seed } from "./seed";

/**
 * Prefer an explicit test database so running tests never truncates the
 * seeded development database. Falls back to DATABASE_URL for CI.
 */
function resolveTestDatabaseUrl(): string {
	if (process.env.TEST_DATABASE_URL) {
		return process.env.TEST_DATABASE_URL;
	}
	try {
		const contents = readFileSync(join(import.meta.dir, "../.env"), "utf8");
		const match = contents.match(/^TEST_DATABASE_URL=(.+)$/m);
		if (match?.[1]) {
			return match[1].trim();
		}
	} catch {
		// No local env file; use the loaded environment below.
	}
	return process.env.DATABASE_URL ?? ENV.DATABASE_URL;
}

const db = createDb({ DATABASE_URL: resolveTestDatabaseUrl() });

beforeEach(async () => {
	await db.execute(sql`
		TRUNCATE TABLE
			"notifications",
			"audit_logs",
			"return_item_units",
			"sale_item_units",
			"reservation_allocation_units",
			"stock_transfer_item_units",
			"garment_units",
			"refunds",
			"return_status_history",
			"return_items",
			"returns",
			"loyalty_transactions",
			"loyalty_accounts",
			"loyalty_rules",
			"payment_events",
			"payments",
			"sale_status_history",
			"sale_items",
			"sales",
			"reservation_payments",
			"reservation_status_history",
			"reservation_allocations",
			"reservation_items",
			"reservations",
			"appointments",
			"product_recommendations",
			"recommendation_runs",
			"customer_events",
			"customer_measurement_profiles",
			"customer_profiles",
			"newsletter_subscribers",
			"branch_settings",
			"stock_transfer_items",
			"stock_transfers",
			"stock_movements",
			"inventory",
			"product_occasions",
			"product_images",
			"product_variants",
			"products",
			"occasions",
			"categories",
			"user_roles",
			"branches",
			"user",
			"session",
			"account",
			"verification"
		RESTART IDENTITY CASCADE
	`);
});

afterAll(async () => {
	await db.execute(sql`
		TRUNCATE TABLE
			"notifications",
			"audit_logs",
			"return_item_units",
			"sale_item_units",
			"reservation_allocation_units",
			"stock_transfer_item_units",
			"garment_units",
			"refunds",
			"return_status_history",
			"return_items",
			"returns",
			"loyalty_transactions",
			"loyalty_accounts",
			"loyalty_rules",
			"payment_events",
			"payments",
			"sale_status_history",
			"sale_items",
			"sales",
			"reservation_payments",
			"reservation_status_history",
			"reservation_allocations",
			"reservation_items",
			"reservations",
			"appointments",
			"product_recommendations",
			"recommendation_runs",
			"customer_events",
			"customer_measurement_profiles",
			"customer_profiles",
			"newsletter_subscribers",
			"branch_settings",
			"stock_transfer_items",
			"stock_transfers",
			"stock_movements",
			"inventory",
			"product_occasions",
			"product_images",
			"product_variants",
			"products",
			"occasions",
			"categories",
			"user_roles",
			"branches",
			"user",
			"session",
			"account",
			"verification"
		RESTART IDENTITY CASCADE
	`);
	await db.$client.close();
});

function one<T>(rows: T[]): T {
	const [row] = rows;
	if (!row) {
		throw new Error("Expected exactly one row");
	}
	return row;
}

type PgFailure = { errno?: string; constraint?: string; message?: string };

/** Drizzle may wrap driver errors; walk the cause chain for the SQLSTATE. */
function pgFailure(error: unknown): PgFailure | undefined {
	let current = error as
		| { errno?: string; constraint?: string; message?: string; cause?: unknown }
		| undefined;
	while (current) {
		if (current.errno) {
			return current;
		}
		current = current.cause as typeof current;
	}
	return undefined;
}

async function expectDbError(
	run: () => Promise<unknown>,
	expected: { errno: string; constraint?: string },
) {
	try {
		await run();
	} catch (error) {
		const failure = pgFailure(error);
		expect(failure?.errno).toBe(expected.errno);
		if (expected.constraint) {
			expect(failure?.constraint).toBe(expected.constraint);
		}
		return;
	}
	throw new Error("Expected the database to reject the statement");
}

async function createCatalogueFixture() {
	const branch = one(
		await db.insert(branches).values({ name: "Chuka Main" }).returning(),
	);
	const otherBranch = one(
		await db.insert(branches).values({ name: "Chuka Annex" }).returning(),
	);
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
				styleNumber: "STY-001",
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
				sku: "SKU-001",
				size: "M",
				colour: "Emerald",
			})
			.returning(),
	);
	return { branch, otherBranch, category, product, variant };
}

/** Catalogue with a SERIALIZED variant and one received garment unit. */
async function createUnitFixture() {
	const { branch, otherBranch, category, product, variant } =
		await createCatalogueFixture();
	const serializedVariant = one(
		await db
			.insert(productVariants)
			.values({
				productId: product.id,
				sku: "SKU-SER-001",
				size: "S",
				trackingMode: "SERIALIZED",
			})
			.returning(),
	);
	const unit = one(
		await db
			.insert(garmentUnits)
			.values({
				variantId: serializedVariant.id,
				branchId: branch.id,
				serial: "SER-000001",
				manufacturerCode: "MFR-000001",
			})
			.returning(),
	);
	return {
		branch,
		otherBranch,
		category,
		product,
		variant,
		serializedVariant,
		unit,
	};
}

async function createAuthUser(id: string) {
	return one(
		await db
			.insert(user)
			.values({ id, name: `User ${id}`, email: `${id}@example.com` })
			.returning(),
	);
}

async function createBranch(name = "Chuka Main") {
	return one(await db.insert(branches).values({ name }).returning());
}

/**
 * Catalogue + inventory + signed-in customer + appointment + reservation.
 * Covers every parent row the reservation tables reference.
 */
async function createReservationFixture() {
	const { branch, variant } = await createCatalogueFixture();
	const inventoryRow = one(
		await db
			.insert(inventory)
			.values({
				variantId: variant.id,
				branchId: branch.id,
				quantityOnHand: 5,
				quantityReserved: 2,
			})
			.returning(),
	);
	const staff = await createAuthUser("staff-1");
	const customer = await createAuthUser("customer-1");
	const profile = one(
		await db
			.insert(customerProfiles)
			.values({ userId: customer.id, fullName: "Test Customer" })
			.returning(),
	);
	const startAt = new Date("2026-12-15T09:00:00Z");
	const endAt = new Date("2026-12-15T09:45:00Z");
	const appointment = one(
		await db
			.insert(appointments)
			.values({
				branchId: branch.id,
				customerProfileId: profile.id,
				startAt,
				endAt,
			})
			.returning(),
	);
	const reservation = one(
		await db
			.insert(reservations)
			.values({
				reference: "RSV-001",
				appointmentId: appointment.id,
				customerProfileId: profile.id,
				createdByUserId: staff.id,
			})
			.returning(),
	);
	return {
		branch,
		variant,
		inventoryRow,
		staff,
		customer,
		profile,
		appointment,
		reservation,
		startAt,
		endAt,
	};
}

/**
 * Catalogue + inventory + customer profile + sale. Covers every parent row
 * the sale, payment and payment-event tables reference.
 */
async function createSaleFixture() {
	const { branch, variant } = await createCatalogueFixture();
	const customer = await createAuthUser("sale-customer");
	const profile = one(
		await db
			.insert(customerProfiles)
			.values({ userId: customer.id, fullName: "Sale Customer" })
			.returning(),
	);
	const sale = one(
		await db
			.insert(sales)
			.values({
				reference: "SALE-20261214-00000001",
				idempotencyKey: "idem-1",
				channel: "POS",
				branchId: branch.id,
				customerProfileId: profile.id,
				subtotalMinor: 1_000,
				totalMinor: 1_000,
			})
			.returning(),
	);
	return { branch, variant, customer, profile, sale };
}

/** Sale with one line plus a requested return, for return/refund constraints. */
async function createReturnFixture() {
	const { branch, variant, customer, profile, sale } =
		await createSaleFixture();
	const line = one(
		await db
			.insert(saleItems)
			.values({
				saleId: sale.id,
				variantId: variant.id,
				quantity: 2,
				unitPriceMinor: 1_000,
				lineTotalMinor: 2_000,
				skuSnapshot: "SKU-001",
				productNameSnapshot: "Aurora Maxi Dress",
			})
			.returning(),
	);
	const ret = one(
		await db
			.insert(returns)
			.values({
				reference: "RET-20261214-00000001",
				saleId: sale.id,
				branchId: branch.id,
				customerProfileId: profile.id,
				reason: "Does not fit",
			})
			.returning(),
	);
	return { branch, variant, customer, profile, sale, line, ret };
}

/** Customer profile for measurement and engagement constraint tests. */ async function createProfileFixture() {
	const customer = await createAuthUser("engagement-customer");
	const profile = one(
		await db
			.insert(customerProfiles)
			.values({ userId: customer.id, fullName: "Engagement Customer" })
			.returning(),
	);
	return { customer, profile };
}

/** Customer profile + loyalty account for ledger constraint tests. */
async function createLoyaltyFixture(pointsBalance = 100) {
	const customer = await createAuthUser("loyalty-customer");
	const profile = one(
		await db
			.insert(customerProfiles)
			.values({ userId: customer.id, fullName: "Loyalty Customer" })
			.returning(),
	);
	const account = one(
		await db
			.insert(loyaltyAccounts)
			.values({ customerProfileId: profile.id, pointsBalance })
			.returning(),
	);
	return { customer, profile, account };
}

describe("catalogue constraints", () => {
	test("rejects a duplicate style number", async () => {
		const { category } = await createCatalogueFixture();

		await expectDbError(
			() =>
				db
					.insert(products)
					.values({
						styleNumber: "STY-001",
						slug: "duplicate-style",
						name: "Duplicate style",
						categoryId: category.id,
						basePriceMinor: 100,
					})
					.returning(),
			{ errno: "23505", constraint: "products_style_number_key" },
		);
	});

	test("rejects a duplicate product slug", async () => {
		const { category } = await createCatalogueFixture();

		await expectDbError(
			() =>
				db
					.insert(products)
					.values({
						styleNumber: "STY-002",
						slug: "aurora-maxi-dress",
						name: "Duplicate slug",
						categoryId: category.id,
						basePriceMinor: 100,
					})
					.returning(),
			{ errno: "23505", constraint: "products_slug_key" },
		);
	});

	test("rejects malformed product slugs", async () => {
		const { category } = await createCatalogueFixture();
		const malformed = [
			"Aurora-Dress",
			"aurora--dress",
			"-aurora",
			"aurora-",
			"aurora dress",
			"aurora_dress",
			"x".repeat(121),
		];

		for (const [index, slug] of malformed.entries()) {
			await expectDbError(
				() =>
					db
						.insert(products)
						.values({
							styleNumber: `STY-BAD-${index}`,
							slug,
							name: `Malformed slug ${index}`,
							categoryId: category.id,
							basePriceMinor: 100,
						})
						.returning(),
				{ errno: "23514", constraint: "products_slug_format_check" },
			);
		}
	});

	test("accepts a 120-character lowercase slug with single hyphens", async () => {
		const { category } = await createCatalogueFixture();
		const slug = `${"a".repeat(60)}-${"b".repeat(59)}`;

		expect(slug).toHaveLength(120);
		const [product] = await db
			.insert(products)
			.values({
				styleNumber: "STY-LONG",
				slug,
				name: "Long slug",
				categoryId: category.id,
				basePriceMinor: 100,
			})
			.returning();
		expect(product?.slug).toBe(slug);
	});

	test("rejects a duplicate SKU", async () => {
		const { product } = await createCatalogueFixture();

		await expectDbError(
			() =>
				db
					.insert(productVariants)
					.values({ productId: product.id, sku: "SKU-001" })
					.returning(),
			{ errno: "23505", constraint: "product_variants_sku_key" },
		);
	});

	test("rejects a variant referencing an unknown product", async () => {
		await expectDbError(
			() =>
				db
					.insert(productVariants)
					.values({
						productId: "00000000-0000-4000-8000-000000000000",
						sku: "SKU-ORPHAN",
					})
					.returning(),
			{
				errno: "23503",
				constraint: "product_variants_product_id_products_id_fkey",
			},
		);
	});

	test("allows only one primary image per product", async () => {
		const { product } = await createCatalogueFixture();

		await db.insert(productImages).values({
			productId: product.id,
			publicId: "primary-1",
			secureUrl: "https://example.com/primary-1.jpg",
			isPrimary: true,
		});

		await expectDbError(
			() =>
				db
					.insert(productImages)
					.values({
						productId: product.id,
						publicId: "primary-2",
						secureUrl: "https://example.com/primary-2.jpg",
						isPrimary: true,
					})
					.returning(),
			{ errno: "23505", constraint: "product_images_primary_per_product_idx" },
		);

		// Non-primary images are not limited by the partial unique index.
		await db.insert(productImages).values([
			{
				productId: product.id,
				publicId: "secondary-1",
				secureUrl: "https://example.com/secondary-1.jpg",
			},
			{
				productId: product.id,
				publicId: "secondary-2",
				secureUrl: "https://example.com/secondary-2.jpg",
			},
		]);
	});
});

describe("inventory constraints", () => {
	test("rejects a duplicate inventory row for variant + branch", async () => {
		const { branch, variant } = await createCatalogueFixture();

		await db
			.insert(inventory)
			.values({ variantId: variant.id, branchId: branch.id });

		await expectDbError(
			() =>
				db
					.insert(inventory)
					.values({ variantId: variant.id, branchId: branch.id })
					.returning(),
			{ errno: "23505", constraint: "inventory_variant_branch_key" },
		);
	});

	test("rejects negative on-hand quantity", async () => {
		const { branch, variant } = await createCatalogueFixture();

		await expectDbError(
			() =>
				db
					.insert(inventory)
					.values({
						variantId: variant.id,
						branchId: branch.id,
						quantityOnHand: -1,
					})
					.returning(),
			{ errno: "23514", constraint: "inventory_quantity_on_hand_check" },
		);
	});

	test("rejects reserved quantity above on-hand quantity", async () => {
		const { branch, variant } = await createCatalogueFixture();

		await expectDbError(
			() =>
				db
					.insert(inventory)
					.values({
						variantId: variant.id,
						branchId: branch.id,
						quantityOnHand: 1,
						quantityReserved: 2,
					})
					.returning(),
			{ errno: "23514", constraint: "inventory_reserved_lte_on_hand_check" },
		);
	});
});

describe("stock movement append-only guard", () => {
	test("rejects updates and deletes of recorded movements", async () => {
		const { branch, variant } = await createCatalogueFixture();
		const movement = one(
			await db
				.insert(stockMovements)
				.values({
					variantId: variant.id,
					branchId: branch.id,
					quantityDelta: 5,
					movementType: "RECEIPT",
				})
				.returning(),
		);

		await expectDbError(
			async () => {
				await db
					.update(stockMovements)
					.set({ note: "edited" })
					.where(sql`${stockMovements.id} = ${movement.id}`);
			},
			{ errno: "P0001" },
		);

		await expectDbError(
			async () => {
				await db
					.delete(stockMovements)
					.where(sql`${stockMovements.id} = ${movement.id}`);
			},
			{ errno: "P0001" },
		);
	});
});

describe("stock transfer constraints", () => {
	test("rejects a transfer between the same branch", async () => {
		const { branch } = await createCatalogueFixture();

		await expectDbError(
			() =>
				db
					.insert(stockTransfers)
					.values({
						reference: "TRF-001",
						fromBranchId: branch.id,
						toBranchId: branch.id,
					})
					.returning(),
			{ errno: "23514", constraint: "stock_transfers_distinct_branches_check" },
		);
	});

	test("rejects a transfer item with zero quantity", async () => {
		const { branch, otherBranch, variant } = await createCatalogueFixture();
		const transfer = one(
			await db
				.insert(stockTransfers)
				.values({
					reference: "TRF-002",
					fromBranchId: branch.id,
					toBranchId: otherBranch.id,
				})
				.returning(),
		);

		await expectDbError(
			() =>
				db
					.insert(stockTransferItems)
					.values({
						transferId: transfer.id,
						variantId: variant.id,
						quantity: 0,
					})
					.returning(),
			{
				errno: "23514",
				constraint: "stock_transfer_items_quantity_positive_check",
			},
		);
	});
});

describe("garment unit constraints", () => {
	test("defaults variants to quantity tracking and rejects a non-positive sequence", async () => {
		const { variant } = await createCatalogueFixture();
		expect(variant.trackingMode).toBe("QUANTITY");
		expect(variant.nextUnitSequence).toBe(1);

		await expectDbError(
			() =>
				db
					.update(productVariants)
					.set({ nextUnitSequence: 0 })
					.where(eq(productVariants.id, variant.id)),
			{
				errno: "23514",
				constraint: "product_variants_next_unit_sequence_check",
			},
		);
	});

	test("rejects a duplicate serial", async () => {
		const { unit, serializedVariant, branch } = await createUnitFixture();

		await expectDbError(
			() =>
				db
					.insert(garmentUnits)
					.values({
						variantId: serializedVariant.id,
						branchId: branch.id,
						serial: unit.serial,
					})
					.returning(),
			{ errno: "23505", constraint: "garment_units_serial_key" },
		);
	});

	test("rejects a blank serial", async () => {
		const { serializedVariant, branch } = await createUnitFixture();

		await expectDbError(
			() =>
				db
					.insert(garmentUnits)
					.values({
						variantId: serializedVariant.id,
						branchId: branch.id,
						serial: "   ",
					})
					.returning(),
			{ errno: "23514", constraint: "garment_units_serial_not_empty_check" },
		);
	});

	test("deduplicates manufacturer codes but allows many NULLs", async () => {
		const { unit, serializedVariant, branch } = await createUnitFixture();

		await expectDbError(
			() =>
				db
					.insert(garmentUnits)
					.values({
						variantId: serializedVariant.id,
						branchId: branch.id,
						serial: "SER-000002",
						manufacturerCode: unit.manufacturerCode,
					})
					.returning(),
			{ errno: "23505", constraint: "garment_units_manufacturer_code_key" },
		);

		// A unique index treats NULLs as distinct, so units without a
		// manufacturer code are not limited.
		await db.insert(garmentUnits).values([
			{
				variantId: serializedVariant.id,
				branchId: branch.id,
				serial: "SER-000003",
			},
			{
				variantId: serializedVariant.id,
				branchId: branch.id,
				serial: "SER-000004",
			},
		]);
	});

	test("restricts deleting a variant or branch referenced by a unit", async () => {
		const { serializedVariant, branch } = await createUnitFixture();

		await expectDbError(
			() =>
				db
					.delete(productVariants)
					.where(eq(productVariants.id, serializedVariant.id)),
			{
				errno: "23001",
				constraint: "garment_units_variant_id_product_variants_id_fkey",
			},
		);

		await expectDbError(
			() => db.delete(branches).where(eq(branches.id, branch.id)),
			{
				errno: "23001",
				constraint: "garment_units_branch_id_branches_id_fkey",
			},
		);
	});

	test("cascades transfer item links and restricts deleting a linked unit", async () => {
		const { unit, branch, otherBranch, serializedVariant } =
			await createUnitFixture();
		const transfer = one(
			await db
				.insert(stockTransfers)
				.values({
					reference: "TRF-UNIT-1",
					fromBranchId: branch.id,
					toBranchId: otherBranch.id,
				})
				.returning(),
		);
		const item = one(
			await db
				.insert(stockTransferItems)
				.values({
					transferId: transfer.id,
					variantId: serializedVariant.id,
					quantity: 1,
				})
				.returning(),
		);
		await db
			.insert(stockTransferItemUnits)
			.values({ transferItemId: item.id, garmentUnitId: unit.id });

		// The unit can only ever be linked to one holder of this kind.
		const secondTransfer = one(
			await db
				.insert(stockTransfers)
				.values({
					reference: "TRF-UNIT-2",
					fromBranchId: branch.id,
					toBranchId: otherBranch.id,
				})
				.returning(),
		);
		const secondItem = one(
			await db
				.insert(stockTransferItems)
				.values({
					transferId: secondTransfer.id,
					variantId: serializedVariant.id,
					quantity: 1,
				})
				.returning(),
		);
		await expectDbError(
			() =>
				db
					.insert(stockTransferItemUnits)
					.values({ transferItemId: secondItem.id, garmentUnitId: unit.id })
					.returning(),
			{
				errno: "23505",
				constraint: "stock_transfer_item_units_active_unit_key",
			},
		);

		// Releasing the first holder frees the unit for a later transfer; the
		// old link stays as history.
		await db
			.update(stockTransferItemUnits)
			.set({ releasedAt: new Date() })
			.where(
				and(
					eq(stockTransferItemUnits.transferItemId, item.id),
					eq(stockTransferItemUnits.garmentUnitId, unit.id),
				),
			);
		await db
			.insert(stockTransferItemUnits)
			.values({ transferItemId: secondItem.id, garmentUnitId: unit.id });

		await expectDbError(
			() => db.delete(garmentUnits).where(eq(garmentUnits.id, unit.id)),
			{
				errno: "23001",
				constraint:
					"stock_transfer_item_units_garment_unit_id_garment_units_id_fkey",
			},
		);

		await db.delete(stockTransfers).where(eq(stockTransfers.id, transfer.id));
		const [remaining] = await db
			.select({ total: count() })
			.from(stockTransferItemUnits)
			.where(eq(stockTransferItemUnits.transferItemId, item.id));
		expect(remaining?.total).toBe(0);
	});

	test("cascades sale item unit links", async () => {
		const { sale, variant } = await createSaleFixture();
		const unit = one(
			await db
				.insert(garmentUnits)
				.values({
					variantId: variant.id,
					branchId: sale.branchId,
					serial: "SER-SALE-1",
				})
				.returning(),
		);
		const line = one(
			await db
				.insert(saleItems)
				.values({
					saleId: sale.id,
					variantId: variant.id,
					quantity: 1,
					unitPriceMinor: 100,
					lineTotalMinor: 100,
					skuSnapshot: "SKU-001",
					productNameSnapshot: "Aurora Maxi Dress",
				})
				.returning(),
		);
		await db
			.insert(saleItemUnits)
			.values({ saleItemId: line.id, garmentUnitId: unit.id });

		await db.delete(saleItems).where(eq(saleItems.id, line.id));

		const [remaining] = await db
			.select({ total: count() })
			.from(saleItemUnits)
			.where(eq(saleItemUnits.saleItemId, line.id));
		expect(remaining?.total).toBe(0);
	});

	test("frees a sold unit for a later sale once its link is released", async () => {
		const { branch, variant } = await createSaleFixture();
		const unit = one(
			await db
				.insert(garmentUnits)
				.values({
					variantId: variant.id,
					branchId: branch.id,
					serial: "SER-SALE-REUSE",
				})
				.returning(),
		);
		const firstSale = one(
			await db
				.insert(sales)
				.values({
					reference: "SALE-REUSE-1",
					idempotencyKey: "idem-reuse-1",
					channel: "POS",
					branchId: branch.id,
					subtotalMinor: 1_000,
					totalMinor: 1_000,
				})
				.returning(),
		);
		const firstLine = one(
			await db
				.insert(saleItems)
				.values({
					saleId: firstSale.id,
					variantId: variant.id,
					quantity: 1,
					unitPriceMinor: 1_000,
					lineTotalMinor: 1_000,
					skuSnapshot: "SKU-001",
					productNameSnapshot: "Aurora Maxi Dress",
				})
				.returning(),
		);
		await db
			.insert(saleItemUnits)
			.values({ saleItemId: firstLine.id, garmentUnitId: unit.id });

		const secondSale = one(
			await db
				.insert(sales)
				.values({
					reference: "SALE-REUSE-2",
					idempotencyKey: "idem-reuse-2",
					channel: "POS",
					branchId: branch.id,
					subtotalMinor: 1_000,
					totalMinor: 1_000,
				})
				.returning(),
		);
		const secondLine = one(
			await db
				.insert(saleItems)
				.values({
					saleId: secondSale.id,
					variantId: variant.id,
					quantity: 1,
					unitPriceMinor: 1_000,
					lineTotalMinor: 1_000,
					skuSnapshot: "SKU-001",
					productNameSnapshot: "Aurora Maxi Dress",
				})
				.returning(),
		);

		await expectDbError(
			() =>
				db
					.insert(saleItemUnits)
					.values({ saleItemId: secondLine.id, garmentUnitId: unit.id }),
			{ errno: "23505", constraint: "sale_item_units_active_unit_key" },
		);

		await db
			.update(saleItemUnits)
			.set({ releasedAt: new Date() })
			.where(
				and(
					eq(saleItemUnits.saleItemId, firstLine.id),
					eq(saleItemUnits.garmentUnitId, unit.id),
				),
			);
		await db
			.insert(saleItemUnits)
			.values({ saleItemId: secondLine.id, garmentUnitId: unit.id });
	});

	test("keeps return unit history reusable across returns", async () => {
		const { branch, variant, sale, line, ret } = await createReturnFixture();
		const unit = one(
			await db
				.insert(garmentUnits)
				.values({
					variantId: variant.id,
					branchId: branch.id,
					serial: "SER-RETURN-REUSE",
				})
				.returning(),
		);
		const firstItem = one(
			await db
				.insert(returnItems)
				.values({
					returnId: ret.id,
					saleItemId: line.id,
					variantId: variant.id,
					quantity: 1,
					condition: "SELLABLE",
					unitRefundMinor: 1_000,
					refundMinor: 1_000,
				})
				.returning(),
		);
		const secondReturn = one(
			await db
				.insert(returns)
				.values({
					reference: "RET-REUSE-2",
					saleId: sale.id,
					branchId: branch.id,
					reason: "Returned again",
				})
				.returning(),
		);
		const secondItem = one(
			await db
				.insert(returnItems)
				.values({
					returnId: secondReturn.id,
					saleItemId: line.id,
					variantId: variant.id,
					quantity: 1,
					condition: "DAMAGED",
					unitRefundMinor: 1_000,
					refundMinor: 1_000,
				})
				.returning(),
		);

		await db
			.insert(returnItemUnits)
			.values({ returnItemId: firstItem.id, garmentUnitId: unit.id });
		await db
			.insert(returnItemUnits)
			.values({ returnItemId: secondItem.id, garmentUnitId: unit.id });

		const [total] = await db
			.select({ value: count() })
			.from(returnItemUnits)
			.where(eq(returnItemUnits.garmentUnitId, unit.id));
		expect(total?.value).toBe(2);
	});
});

describe("user role constraints", () => {
	async function createUser(id = "user-1") {
		return await db
			.insert(user)
			.values({ id, name: "Test Staff", email: `${id}@example.com` })
			.returning();
	}

	test("treats NULL branch scope as equal for uniqueness", async () => {
		const [staff] = await createUser();
		if (!staff) {
			throw new Error("Expected a user");
		}
		await db
			.insert(userRoles)
			.values({ userId: staff.id, role: "OWNER", branchId: null });

		await expectDbError(
			() =>
				db
					.insert(userRoles)
					.values({ userId: staff.id, role: "OWNER", branchId: null })
					.returning(),
			{ errno: "23505", constraint: "user_roles_user_role_branch_key" },
		);
	});

	test("requires branch scope for non-owner roles", async () => {
		const [staff] = await createUser();
		if (!staff) {
			throw new Error("Expected a user");
		}

		await expectDbError(
			() =>
				db
					.insert(userRoles)
					.values({ userId: staff.id, role: "SALES", branchId: null })
					.returning(),
			{ errno: "23514", constraint: "user_roles_branch_scope_check" },
		);
	});
});

describe("branch settings constraints", () => {
	test("allows one settings row per branch", async () => {
		const branch = await createBranch();
		await db.insert(branchSettings).values({ branchId: branch.id });

		await expectDbError(
			() =>
				db.insert(branchSettings).values({ branchId: branch.id }).returning(),
			{ errno: "23505", constraint: "branch_settings_branch_id_key" },
		);
	});

	test("rejects invalid capacity, slot, grace, expiry and opening hours", async () => {
		const cases: Array<{
			values: Partial<typeof branchSettings.$inferInsert>;
			constraint: string;
		}> = [
			{
				values: { fittingCapacity: 0 },
				constraint: "branch_settings_fitting_capacity_check",
			},
			{
				values: { appointmentSlotMinutes: 0 },
				constraint: "branch_settings_appointment_slot_minutes_check",
			},
			{
				values: { holdGraceMinutes: -1 },
				constraint: "branch_settings_hold_grace_minutes_check",
			},
			{
				values: { pendingExpiryHours: 0 },
				constraint: "branch_settings_pending_expiry_hours_check",
			},
			{
				values: { openingTime: "18:00", closingTime: "09:00" },
				constraint: "branch_settings_opening_before_closing_check",
			},
			{
				values: { closedWeekdays: [7] },
				constraint: "branch_settings_closed_weekdays_check",
			},
			{
				values: { priorityFeeMinor: -1 },
				constraint: "branch_settings_priority_fee_minor_check",
			},
		];

		for (const [index, testCase] of cases.entries()) {
			const branch = await createBranch(`Branch ${index}`);
			await expectDbError(
				() =>
					db
						.insert(branchSettings)
						.values({ branchId: branch.id, ...testCase.values })
						.returning(),
				{ errno: "23514", constraint: testCase.constraint },
			);
		}
	});
});

describe("customer profile constraints", () => {
	test("allows one profile per user", async () => {
		const customer = await createAuthUser("customer-1");
		await db.insert(customerProfiles).values({ userId: customer.id });

		await expectDbError(
			() =>
				db.insert(customerProfiles).values({ userId: customer.id }).returning(),
			{ errno: "23505", constraint: "customer_profiles_user_id_key" },
		);
	});
});

describe("measurement profile constraints", () => {
	test("rejects a measurement outside the plausible 20-300 cm range", async () => {
		const { profile } = await createProfileFixture();

		await expectDbError(
			() =>
				db
					.insert(customerMeasurementProfiles)
					.values({ customerProfileId: profile.id, bustCm: 19 })
					.returning(),
			{
				errno: "23514",
				constraint: "customer_measurement_profiles_bust_cm_check",
			},
		);
	});

	test("rejects a snapshot with no measurement at all", async () => {
		const { profile } = await createProfileFixture();

		await expectDbError(
			() =>
				db
					.insert(customerMeasurementProfiles)
					.values({ customerProfileId: profile.id, notes: "No values" })
					.returning(),
			{
				errno: "23514",
				constraint: "customer_measurement_profiles_at_least_one_check",
			},
		);
	});

	test("accepts half-centimetre values inside the range", async () => {
		const { profile } = await createProfileFixture();

		const row = one(
			await db
				.insert(customerMeasurementProfiles)
				.values({ customerProfileId: profile.id, waistCm: 72.5, unit: "IN" })
				.returning(),
		);
		expect(row.waistCm).toBe(72.5);
		expect(row.unit).toBe("IN");
	});
});

describe("engagement event constraints", () => {
	test("rejects a search term longer than 100 characters", async () => {
		const { profile } = await createProfileFixture();

		await expectDbError(
			() =>
				db
					.insert(customerEvents)
					.values({
						customerProfileId: profile.id,
						eventType: "PRODUCT_SEARCH",
						searchTerm: "x".repeat(101),
					})
					.returning(),
			{
				errno: "23514",
				constraint: "customer_events_search_term_length_check",
			},
		);
	});

	test("deletes measurements and events when the customer profile is deleted", async () => {
		const { profile } = await createProfileFixture();
		await db
			.insert(customerMeasurementProfiles)
			.values({ customerProfileId: profile.id, hipsCm: 96 });
		await db
			.insert(customerEvents)
			.values({ customerProfileId: profile.id, eventType: "PRODUCT_VIEW" });

		await db
			.delete(customerProfiles)
			.where(eq(customerProfiles.id, profile.id));

		const [measurements] = await db
			.select({ total: count() })
			.from(customerMeasurementProfiles)
			.where(eq(customerMeasurementProfiles.customerProfileId, profile.id));
		const [events] = await db
			.select({ total: count() })
			.from(customerEvents)
			.where(eq(customerEvents.customerProfileId, profile.id));
		expect(measurements?.total).toBe(0);
		expect(events?.total).toBe(0);
	});
});

describe("recommendation run constraints", () => {
	async function createRecommendationFixture() {
		const { profile } = await createProfileFixture();
		const { product } = await createCatalogueFixture();
		const otherProduct = one(
			await db
				.insert(products)
				.values({
					styleNumber: "STY-002",
					slug: "second-dress",
					name: "Second Dress",
					categoryId: product.categoryId,
					basePriceMinor: 500,
				})
				.returning(),
		);
		const run = one(
			await db
				.insert(recommendationRuns)
				.values({
					customerProfileId: profile.id,
					algorithmVersion: "test-v1",
					generatedAt: new Date("2026-12-15T09:00:00Z"),
					expiresAt: new Date("2026-12-16T09:00:00Z"),
				})
				.returning(),
		);
		return { profile, product, otherProduct, run };
	}

	test("rejects a run whose expiry is not after its generation time", async () => {
		const { profile } = await createProfileFixture();
		const generatedAt = new Date("2026-12-15T09:00:00Z");

		await expectDbError(
			() =>
				db
					.insert(recommendationRuns)
					.values({
						customerProfileId: profile.id,
						algorithmVersion: "test-v1",
						generatedAt,
						expiresAt: generatedAt,
					})
					.returning(),
			{
				errno: "23514",
				constraint: "recommendation_runs_expiry_check",
			},
		);
	});

	test("rejects duplicate products, duplicate ranks, non-positive ranks and empty reasons", async () => {
		const { product, otherProduct, run } = await createRecommendationFixture();
		const base = {
			runId: run.id,
			productId: product.id,
			score: 10,
			reason: "Because you viewed this style",
			rank: 1,
		};
		await db.insert(productRecommendations).values(base);

		await expectDbError(
			() =>
				db
					.insert(productRecommendations)
					.values({ ...base, rank: 2 })
					.returning(),
			{
				errno: "23505",
				constraint: "product_recommendations_run_product_key",
			},
		);

		await expectDbError(
			() =>
				db
					.insert(productRecommendations)
					.values({ ...base, productId: otherProduct.id })
					.returning(),
			{
				errno: "23505",
				constraint: "product_recommendations_run_rank_key",
			},
		);

		await expectDbError(
			() =>
				db
					.insert(productRecommendations)
					.values({
						...base,
						productId: otherProduct.id,
						rank: 0,
					})
					.returning(),
			{
				errno: "23514",
				constraint: "product_recommendations_rank_check",
			},
		);

		await expectDbError(
			() =>
				db
					.insert(productRecommendations)
					.values({
						...base,
						productId: otherProduct.id,
						rank: 2,
						reason: "   ",
					})
					.returning(),
			{
				errno: "23514",
				constraint: "product_recommendations_reason_check",
			},
		);
	});

	test("cascades product rows when the run or profile is deleted", async () => {
		const { profile, product, run } = await createRecommendationFixture();
		await db.insert(productRecommendations).values({
			runId: run.id,
			productId: product.id,
			score: 10,
			reason: "Popular right now",
			rank: 1,
		});

		await db
			.delete(recommendationRuns)
			.where(eq(recommendationRuns.id, run.id));
		const [afterRunDelete] = await db
			.select({ total: count() })
			.from(productRecommendations)
			.where(eq(productRecommendations.runId, run.id));
		expect(afterRunDelete?.total).toBe(0);

		const secondRun = one(
			await db
				.insert(recommendationRuns)
				.values({
					customerProfileId: profile.id,
					algorithmVersion: "test-v1",
					expiresAt: new Date("2026-12-16T09:00:00Z"),
				})
				.returning(),
		);
		await db.insert(productRecommendations).values({
			runId: secondRun.id,
			productId: product.id,
			score: 5,
			reason: "Popular right now",
			rank: 1,
		});

		await db
			.delete(customerProfiles)
			.where(eq(customerProfiles.id, profile.id));
		const [runs] = await db
			.select({ total: count() })
			.from(recommendationRuns)
			.where(eq(recommendationRuns.customerProfileId, profile.id));
		const [rows] = await db
			.select({ total: count() })
			.from(productRecommendations)
			.where(eq(productRecommendations.runId, secondRun.id));
		expect(runs?.total).toBe(0);
		expect(rows?.total).toBe(0);
	});

	test("restricts deleting a product referenced by a recommendation", async () => {
		const { product, run } = await createRecommendationFixture();
		await db.insert(productRecommendations).values({
			runId: run.id,
			productId: product.id,
			score: 10,
			reason: "Popular right now",
			rank: 1,
		});

		await expectDbError(
			() => db.delete(products).where(eq(products.id, product.id)),
			{ errno: "23001" },
		);
	});
});

describe("notification constraints", () => {
	test("rejects a duplicate dedupe key", async () => {
		const customer = await createAuthUser("notification-dedupe");
		const base = {
			recipientUserId: customer.id,
			type: "RESERVATION_READY" as const,
			title: "Reservation ready",
			body: "Your garments are ready.",
			dedupeKey: "RESERVATION_READY:one",
		};
		await db.insert(notifications).values(base);

		await expectDbError(
			() => db.insert(notifications).values(base).returning(),
			{ errno: "23505", constraint: "notifications_dedupe_key_key" },
		);
	});

	test("rejects a negative delivery attempt count", async () => {
		const customer = await createAuthUser("notification-attempts");

		await expectDbError(
			() =>
				db
					.insert(notifications)
					.values({
						recipientUserId: customer.id,
						type: "APPOINTMENT_REMINDER",
						title: "Appointment reminder",
						body: "Your fitting is soon.",
						dedupeKey: "REMINDER:negative",
						deliveryAttempts: -1,
					})
					.returning(),
			{
				errno: "23514",
				constraint: "notifications_delivery_attempts_check",
			},
		);
	});

	test("deletes notifications when the recipient user is deleted", async () => {
		const customer = await createAuthUser("notification-cascade");
		await db.insert(notifications).values({
			recipientUserId: customer.id,
			type: "SALE_PAID",
			title: "Payment received",
			body: "We received your payment.",
			dedupeKey: "SALE_PAID:cascade",
		});

		await db.delete(user).where(eq(user.id, customer.id));

		const [remaining] = await db
			.select({ total: count() })
			.from(notifications)
			.where(eq(notifications.recipientUserId, customer.id));
		expect(remaining?.total).toBe(0);
	});
});

describe("appointment and reservation constraints", () => {
	test("rejects an appointment that does not end after it starts", async () => {
		const { branch, profile, startAt } = await createReservationFixture();

		await expectDbError(
			() =>
				db
					.insert(appointments)
					.values({
						branchId: branch.id,
						customerProfileId: profile.id,
						startAt,
						endAt: startAt,
					})
					.returning(),
			{ errno: "23514", constraint: "appointments_end_after_start_check" },
		);
	});

	test("rejects a duplicate reservation reference", async () => {
		const { branch, profile, startAt, endAt } =
			await createReservationFixture();
		const secondAppointment = one(
			await db
				.insert(appointments)
				.values({
					branchId: branch.id,
					customerProfileId: profile.id,
					startAt,
					endAt,
				})
				.returning(),
		);

		await expectDbError(
			() =>
				db
					.insert(reservations)
					.values({
						reference: "RSV-001",
						appointmentId: secondAppointment.id,
						customerProfileId: profile.id,
					})
					.returning(),
			{ errno: "23505", constraint: "reservations_reference_key" },
		);
	});
});

describe("priority reservation constraints", () => {
	test("rejects a negative fee and a NONE status carrying a fee", async () => {
		const { reservation } = await createReservationFixture();

		await expectDbError(
			() =>
				db
					.update(reservations)
					.set({ priorityFeeStatus: "PENDING", priorityFeeMinor: -1 })
					.where(eq(reservations.id, reservation.id)),
			{ errno: "23514", constraint: "reservations_priority_fee_minor_check" },
		);

		await expectDbError(
			() =>
				db
					.update(reservations)
					.set({ priorityFeeMinor: 100 })
					.where(eq(reservations.id, reservation.id)),
			{
				errno: "23514",
				constraint: "reservations_priority_fee_status_amount_check",
			},
		);
	});

	test("rejects a non-positive payment amount", async () => {
		const { reservation } = await createReservationFixture();

		await expectDbError(
			() =>
				db
					.insert(reservationPayments)
					.values({
						reservationId: reservation.id,
						amountMinor: 0,
						provider: "MOCK",
						idempotencyKey: "PRIORITY:zero",
					})
					.returning(),
			{
				errno: "23514",
				constraint: "reservation_payments_amount_minor_positive_check",
			},
		);
	});

	test("deduplicates idempotency keys and provider references but allows NULL references", async () => {
		const { reservation } = await createReservationFixture();
		const base = {
			reservationId: reservation.id,
			amountMinor: 20_000,
			provider: "MOCK",
		};
		await db.insert(reservationPayments).values({
			...base,
			providerReference: "mock-ref-1",
			idempotencyKey: "PRIORITY:one",
		});

		await expectDbError(
			() =>
				db
					.insert(reservationPayments)
					.values({
						...base,
						providerReference: "mock-ref-2",
						idempotencyKey: "PRIORITY:one",
					})
					.returning(),
			{
				errno: "23505",
				constraint: "reservation_payments_idempotency_key_key",
			},
		);

		await expectDbError(
			() =>
				db
					.insert(reservationPayments)
					.values({
						...base,
						providerReference: "mock-ref-1",
						idempotencyKey: "PRIORITY:two",
					})
					.returning(),
			{
				errno: "23505",
				constraint: "reservation_payments_provider_reference_key",
			},
		);

		// NULL provider references are not constrained by the unique index.
		await db.insert(reservationPayments).values([
			{ ...base, idempotencyKey: "PRIORITY:null-1" },
			{ ...base, idempotencyKey: "PRIORITY:null-2" },
		]);
	});
});

describe("reservation item and allocation constraints", () => {
	test("rejects a reservation item with zero quantity", async () => {
		const { reservation, variant } = await createReservationFixture();

		await expectDbError(
			() =>
				db
					.insert(reservationItems)
					.values({
						reservationId: reservation.id,
						variantId: variant.id,
						quantity: 0,
					})
					.returning(),
			{
				errno: "23514",
				constraint: "reservation_items_quantity_positive_check",
			},
		);
	});

	test("rejects the same variant twice in one reservation", async () => {
		const { reservation, variant } = await createReservationFixture();
		await db.insert(reservationItems).values({
			reservationId: reservation.id,
			variantId: variant.id,
			quantity: 1,
		});

		await expectDbError(
			() =>
				db
					.insert(reservationItems)
					.values({
						reservationId: reservation.id,
						variantId: variant.id,
						quantity: 1,
					})
					.returning(),
			{
				errno: "23505",
				constraint: "reservation_items_reservation_variant_key",
			},
		);
	});

	test("rejects an allocation with zero quantity", async () => {
		const { reservation, variant, inventoryRow } =
			await createReservationFixture();
		const item = one(
			await db
				.insert(reservationItems)
				.values({
					reservationId: reservation.id,
					variantId: variant.id,
					quantity: 1,
				})
				.returning(),
		);

		await expectDbError(
			() =>
				db
					.insert(reservationAllocations)
					.values({
						reservationItemId: item.id,
						inventoryId: inventoryRow.id,
						quantity: 0,
					})
					.returning(),
			{
				errno: "23514",
				constraint: "reservation_allocations_quantity_positive_check",
			},
		);
	});
});

describe("reservation status history append-only guard", () => {
	test("rejects updates and deletes of recorded transitions", async () => {
		const { reservation } = await createReservationFixture();
		const history = one(
			await db
				.insert(reservationStatusHistory)
				.values({
					reservationId: reservation.id,
					fromStatus: null,
					toStatus: "CONFIRMED",
					reason: "Created",
				})
				.returning(),
		);

		await expectDbError(
			async () => {
				await db
					.update(reservationStatusHistory)
					.set({ reason: "edited" })
					.where(sql`${reservationStatusHistory.id} = ${history.id}`);
			},
			{ errno: "P0001" },
		);

		await expectDbError(
			async () => {
				await db
					.delete(reservationStatusHistory)
					.where(sql`${reservationStatusHistory.id} = ${history.id}`);
			},
			{ errno: "P0001" },
		);
	});

	test("rejects a no-op transition row", async () => {
		const { reservation } = await createReservationFixture();

		await expectDbError(
			() =>
				db
					.insert(reservationStatusHistory)
					.values({
						reservationId: reservation.id,
						fromStatus: "CONFIRMED",
						toStatus: "CONFIRMED",
					})
					.returning(),
			{
				errno: "23514",
				constraint: "reservation_status_history_transition_check",
			},
		);
	});
});

describe("sale constraints", () => {
	test("rejects overpayment", async () => {
		const { branch } = await createSaleFixture();

		await expectDbError(
			() =>
				db
					.insert(sales)
					.values({
						reference: "SALE-OVERPAY",
						idempotencyKey: "sale-overpay",
						channel: "POS",
						branchId: branch.id,
						subtotalMinor: 1_000,
						totalMinor: 1_000,
						amountPaidMinor: 1_001,
					})
					.returning(),
			{ errno: "23514", constraint: "sales_amount_paid_lte_total_check" },
		);
	});

	test("rejects a priority credit above the sale total", async () => {
		const { branch } = await createSaleFixture();

		await expectDbError(
			() =>
				db
					.insert(sales)
					.values({
						reference: "SALE-PRIORITY-OVER",
						idempotencyKey: "sale-priority-over",
						channel: "POS",
						branchId: branch.id,
						subtotalMinor: 1_000,
						totalMinor: 1_000,
						priorityCreditMinor: 1_001,
					})
					.returning(),
			{ errno: "23514", constraint: "sales_priority_credit_lte_total_check" },
		);
	});

	test("rejects a sale total that does not equal subtotal minus discount", async () => {
		const { branch } = await createSaleFixture();

		await expectDbError(
			() =>
				db
					.insert(sales)
					.values({
						reference: "SALE-BAD-TOTAL",
						idempotencyKey: "sale-bad-total",
						channel: "POS",
						branchId: branch.id,
						subtotalMinor: 1_000,
						discountMinor: 100,
						totalMinor: 950,
					})
					.returning(),
			{ errno: "23514", constraint: "sales_total_check" },
		);
	});

	test("rejects a duplicate idempotency key", async () => {
		const { sale } = await createSaleFixture();

		await expectDbError(
			() =>
				db
					.insert(sales)
					.values({
						reference: "SALE-DUPLICATE-KEY",
						idempotencyKey: sale.idempotencyKey,
						channel: "POS",
						branchId: sale.branchId,
						subtotalMinor: 100,
						totalMinor: 100,
					})
					.returning(),
			{ errno: "23505", constraint: "sales_idempotency_key_key" },
		);
	});

	test("rejects invalid loyalty redemption fields", async () => {
		const { branch } = await createSaleFixture();
		const base = {
			channel: "POS" as const,
			branchId: branch.id,
			subtotalMinor: 1_000,
			totalMinor: 1_000,
		};

		await expectDbError(
			() =>
				db
					.insert(sales)
					.values({
						...base,
						reference: "SALE-LOYALTY-NEGATIVE-POINTS",
						idempotencyKey: "sale-loyalty-negative-points",
						loyaltyPointsRequested: -1,
					})
					.returning(),
			{ errno: "23514", constraint: "sales_loyalty_points_requested_check" },
		);

		await expectDbError(
			() =>
				db
					.insert(sales)
					.values({
						...base,
						reference: "SALE-LOYALTY-NEGATIVE-VALUE",
						idempotencyKey: "sale-loyalty-negative-value",
						loyaltyValueMinor: -1,
					})
					.returning(),
			{ errno: "23514", constraint: "sales_loyalty_value_minor_check" },
		);

		await expectDbError(
			() =>
				db
					.insert(sales)
					.values({
						...base,
						reference: "SALE-LOYALTY-OVER-TOTAL",
						idempotencyKey: "sale-loyalty-over-total",
						loyaltyPointsRequested: 10,
						loyaltyValueMinor: 1_001,
					})
					.returning(),
			{ errno: "23514", constraint: "sales_loyalty_value_lte_total_check" },
		);
	});
});

describe("sale item constraints", () => {
	test("rejects a line total that does not match price times quantity minus discount", async () => {
		const { sale, variant } = await createSaleFixture();

		await expectDbError(
			() =>
				db
					.insert(saleItems)
					.values({
						saleId: sale.id,
						variantId: variant.id,
						quantity: 2,
						unitPriceMinor: 100,
						lineTotalMinor: 201,
						skuSnapshot: "SKU-001",
						productNameSnapshot: "Aurora Maxi Dress",
					})
					.returning(),
			{ errno: "23514", constraint: "sale_items_line_total_check" },
		);
	});

	test("rejects the same variant twice in one sale", async () => {
		const { sale, variant } = await createSaleFixture();
		const line = {
			saleId: sale.id,
			variantId: variant.id,
			quantity: 1,
			unitPriceMinor: 100,
			lineTotalMinor: 100,
			skuSnapshot: "SKU-001",
			productNameSnapshot: "Aurora Maxi Dress",
		};
		await db.insert(saleItems).values(line);

		await expectDbError(() => db.insert(saleItems).values(line).returning(), {
			errno: "23505",
			constraint: "sale_items_sale_variant_key",
		});
	});
});

describe("payment constraints", () => {
	test("rejects a non-positive payment amount", async () => {
		const { sale } = await createSaleFixture();

		await expectDbError(
			() =>
				db
					.insert(payments)
					.values({
						saleId: sale.id,
						method: "CASH",
						amountMinor: 0,
						idempotencyKey: "payment-zero",
					})
					.returning(),
			{ errno: "23514", constraint: "payments_amount_minor_positive_check" },
		);
	});

	test("deduplicates payment events by provider and event id", async () => {
		const { sale } = await createSaleFixture();
		const event = {
			provider: "PAYSTACK",
			providerEventId: "evt-001",
			eventType: "charge.success",
			saleId: sale.id,
		};
		await db.insert(paymentEvents).values(event);

		await expectDbError(
			() => db.insert(paymentEvents).values(event).returning(),
			{ errno: "23505", constraint: "payment_events_provider_event_key" },
		);
	});
});

describe("sale status history append-only guard", () => {
	test("rejects updates and deletes of recorded transitions", async () => {
		const { sale } = await createSaleFixture();
		const history = one(
			await db
				.insert(saleStatusHistory)
				.values({
					saleId: sale.id,
					fromStatus: null,
					toStatus: "PENDING_PAYMENT",
					reason: "Created",
				})
				.returning(),
		);

		await expectDbError(
			async () => {
				await db
					.update(saleStatusHistory)
					.set({ reason: "edited" })
					.where(sql`${saleStatusHistory.id} = ${history.id}`);
			},
			{ errno: "P0001" },
		);

		await expectDbError(
			async () => {
				await db
					.delete(saleStatusHistory)
					.where(sql`${saleStatusHistory.id} = ${history.id}`);
			},
			{ errno: "P0001" },
		);
	});

	test("rejects a no-op transition row", async () => {
		const { sale } = await createSaleFixture();

		await expectDbError(
			() =>
				db
					.insert(saleStatusHistory)
					.values({
						saleId: sale.id,
						fromStatus: "PAID",
						toStatus: "PAID",
					})
					.returning(),
			{
				errno: "23514",
				constraint: "sale_status_history_transition_check",
			},
		);
	});
});

describe("return and refund constraints", () => {
	test("rejects a duplicate return reference", async () => {
		const { branch, sale } = await createReturnFixture();

		await expectDbError(
			() =>
				db
					.insert(returns)
					.values({
						reference: "RET-20261214-00000001",
						saleId: sale.id,
						branchId: branch.id,
						reason: "Duplicate",
					})
					.returning(),
			{ errno: "23505", constraint: "returns_reference_key" },
		);
	});

	test("rejects a return item whose refund is not unit times quantity", async () => {
		const { ret, line, variant } = await createReturnFixture();

		await expectDbError(
			() =>
				db
					.insert(returnItems)
					.values({
						returnId: ret.id,
						saleItemId: line.id,
						variantId: variant.id,
						quantity: 2,
						condition: "SELLABLE",
						unitRefundMinor: 500,
						refundMinor: 999,
					})
					.returning(),
			{ errno: "23514", constraint: "return_items_refund_total_check" },
		);
	});

	test("rejects a zero return quantity", async () => {
		const { ret, line, variant } = await createReturnFixture();

		await expectDbError(
			() =>
				db
					.insert(returnItems)
					.values({
						returnId: ret.id,
						saleItemId: line.id,
						variantId: variant.id,
						quantity: 0,
						condition: "SELLABLE",
						unitRefundMinor: 0,
						refundMinor: 0,
					})
					.returning(),
			{ errno: "23514", constraint: "return_items_quantity_positive_check" },
		);
	});

	test("rejects the same sale item twice in one return", async () => {
		const { ret, line, variant } = await createReturnFixture();
		const item = {
			returnId: ret.id,
			saleItemId: line.id,
			variantId: variant.id,
			quantity: 1,
			condition: "SELLABLE" as const,
			unitRefundMinor: 1_000,
			refundMinor: 1_000,
		};
		await db.insert(returnItems).values(item);

		await expectDbError(() => db.insert(returnItems).values(item).returning(), {
			errno: "23505",
			constraint: "return_items_return_sale_item_key",
		});
	});

	test("rejects a non-positive refund and duplicate idempotency keys", async () => {
		const { sale, ret } = await createReturnFixture();

		await expectDbError(
			() =>
				db
					.insert(refunds)
					.values({
						returnId: ret.id,
						saleId: sale.id,
						method: "CASH",
						amountMinor: 0,
						idempotencyKey: "REFUND:zero",
					})
					.returning(),
			{ errno: "23514", constraint: "refunds_amount_minor_positive_check" },
		);

		const refund = {
			returnId: ret.id,
			saleId: sale.id,
			method: "CASH" as const,
			amountMinor: 100,
			idempotencyKey: "REFUND:duplicate",
		};
		await db.insert(refunds).values(refund);

		await expectDbError(() => db.insert(refunds).values(refund).returning(), {
			errno: "23505",
			constraint: "refunds_idempotency_key_key",
		});
	});

	test("deduplicates provider refund references but allows NULLs", async () => {
		const { sale, ret } = await createReturnFixture();
		const refund = {
			returnId: ret.id,
			saleId: sale.id,
			method: "CARD" as const,
			amountMinor: 100,
			provider: "PAYSTACK",
			providerReference: "ps-ref-1",
		};
		await db
			.insert(refunds)
			.values({ ...refund, idempotencyKey: "REFUND:provider-1" });

		await expectDbError(
			() =>
				db
					.insert(refunds)
					.values({ ...refund, idempotencyKey: "REFUND:provider-2" })
					.returning(),
			{ errno: "23505", constraint: "refunds_provider_reference_key" },
		);

		// NULL provider references are not constrained by the unique index.
		await db.insert(refunds).values([
			{
				returnId: ret.id,
				saleId: sale.id,
				method: "CASH",
				amountMinor: 100,
				idempotencyKey: "REFUND:null-1",
			},
			{
				returnId: ret.id,
				saleId: sale.id,
				method: "CASH",
				amountMinor: 100,
				idempotencyKey: "REFUND:null-2",
			},
		]);
	});

	test("restricts deleting a sale that has a return", async () => {
		const { sale } = await createReturnFixture();

		await expectDbError(() => db.delete(sales).where(eq(sales.id, sale.id)), {
			errno: "23001",
			constraint: "returns_sale_id_sales_id_fkey",
		});
	});

	test("cascades items when the return is deleted", async () => {
		const { ret, line, variant } = await createReturnFixture();
		await db.insert(returnItems).values({
			returnId: ret.id,
			saleItemId: line.id,
			variantId: variant.id,
			quantity: 1,
			condition: "SELLABLE",
			unitRefundMinor: 1_000,
			refundMinor: 1_000,
		});

		await db.delete(returns).where(eq(returns.id, ret.id));

		const [items] = await db
			.select({ total: count() })
			.from(returnItems)
			.where(eq(returnItems.returnId, ret.id));
		expect(items?.total).toBe(0);
	});
});

describe("return status history append-only guard", () => {
	test("rejects updates and deletes of recorded transitions", async () => {
		const { ret } = await createReturnFixture();
		const history = one(
			await db
				.insert(returnStatusHistory)
				.values({
					returnId: ret.id,
					fromStatus: null,
					toStatus: "REQUESTED",
					reason: "Created",
				})
				.returning(),
		);

		await expectDbError(
			async () => {
				await db
					.update(returnStatusHistory)
					.set({ reason: "edited" })
					.where(sql`${returnStatusHistory.id} = ${history.id}`);
			},
			{ errno: "P0001" },
		);

		await expectDbError(
			async () => {
				await db
					.delete(returnStatusHistory)
					.where(sql`${returnStatusHistory.id} = ${history.id}`);
			},
			{ errno: "P0001" },
		);
	});

	test("rejects a no-op transition row", async () => {
		const { ret } = await createReturnFixture();

		await expectDbError(
			() =>
				db
					.insert(returnStatusHistory)
					.values({
						returnId: ret.id,
						fromStatus: "APPROVED",
						toStatus: "APPROVED",
					})
					.returning(),
			{
				errno: "23514",
				constraint: "return_status_history_transition_check",
			},
		);
	});
});

describe("loyalty constraints", () => {
	test("rejects a negative account balance projection", async () => {
		const { account } = await createLoyaltyFixture();

		await expectDbError(
			() =>
				db
					.update(loyaltyAccounts)
					.set({ pointsBalance: -1 })
					.where(sql`${loyaltyAccounts.id} = ${account.id}`),
			{
				errno: "23514",
				constraint: "loyalty_accounts_points_balance_check",
			},
		);
	});

	test("rejects negative held points or a hold above the balance", async () => {
		const { account } = await createLoyaltyFixture(100);

		await expectDbError(
			() =>
				db
					.update(loyaltyAccounts)
					.set({ pointsHeld: -1 })
					.where(sql`${loyaltyAccounts.id} = ${account.id}`),
			{ errno: "23514", constraint: "loyalty_accounts_points_held_check" },
		);

		await expectDbError(
			() =>
				db
					.update(loyaltyAccounts)
					.set({ pointsHeld: 101 })
					.where(sql`${loyaltyAccounts.id} = ${account.id}`),
			{
				errno: "23514",
				constraint: "loyalty_accounts_points_held_lte_balance_check",
			},
		);

		// A hold equal to the balance is allowed.
		const [held] = await db
			.update(loyaltyAccounts)
			.set({ pointsHeld: 100 })
			.where(sql`${loyaltyAccounts.id} = ${account.id}`)
			.returning();
		expect(held?.pointsHeld).toBe(100);
	});

	test("rejects a zero points delta", async () => {
		const { account } = await createLoyaltyFixture();

		await expectDbError(
			() =>
				db
					.insert(loyaltyTransactions)
					.values({
						accountId: account.id,
						type: "ADJUST",
						pointsDelta: 0,
						balanceAfter: 100,
						idempotencyKey: "ADJUST:zero",
					})
					.returning(),
			{
				errno: "23514",
				constraint: "loyalty_transactions_points_delta_check",
			},
		);
	});

	test("rejects a negative balance_after", async () => {
		const { account } = await createLoyaltyFixture();

		await expectDbError(
			() =>
				db
					.insert(loyaltyTransactions)
					.values({
						accountId: account.id,
						type: "REDEEM",
						pointsDelta: -10,
						balanceAfter: -1,
						idempotencyKey: "REDEEM:negative",
					})
					.returning(),
			{
				errno: "23514",
				constraint: "loyalty_transactions_balance_after_check",
			},
		);
	});

	test("deduplicates ledger idempotency keys", async () => {
		const { account } = await createLoyaltyFixture();
		const entry = {
			accountId: account.id,
			type: "EARN" as const,
			pointsDelta: 10,
			balanceAfter: 110,
			idempotencyKey: "EARN:duplicate",
		};
		await db.insert(loyaltyTransactions).values(entry);

		await expectDbError(
			() => db.insert(loyaltyTransactions).values(entry).returning(),
			{
				errno: "23505",
				constraint: "loyalty_transactions_idempotency_key_key",
			},
		);
	});

	test("rejects a rule whose effective window ends before it starts", async () => {
		await expectDbError(
			() =>
				db
					.insert(loyaltyRules)
					.values({
						effectiveFrom: new Date("2026-01-02T00:00:00Z"),
						effectiveTo: new Date("2026-01-01T00:00:00Z"),
					})
					.returning(),
			{
				errno: "23514",
				constraint: "loyalty_rules_effective_window_check",
			},
		);
	});
});

describe("audit log append-only guard", () => {
	test("rejects updates and deletes of recorded entries", async () => {
		const entry = one(
			await db
				.insert(auditLogs)
				.values({
					action: "product.create",
					entityType: "product",
					entityId: "00000000-0000-4000-8000-000000000001",
					after: { name: "Aurora Maxi Dress" },
				})
				.returning(),
		);

		await expectDbError(
			async () => {
				await db
					.update(auditLogs)
					.set({ action: "edited" })
					.where(sql`${auditLogs.id} = ${entry.id}`);
			},
			{ errno: "P0001" },
		);

		await expectDbError(
			async () => {
				await db.delete(auditLogs).where(sql`${auditLogs.id} = ${entry.id}`);
			},
			{ errno: "P0001" },
		);
	});
});

describe("loyalty ledger append-only guard", () => {
	test("rejects updates and deletes of posted entries", async () => {
		const { account } = await createLoyaltyFixture();
		const entry = one(
			await db
				.insert(loyaltyTransactions)
				.values({
					accountId: account.id,
					type: "EARN",
					pointsDelta: 10,
					balanceAfter: 110,
					idempotencyKey: "EARN:append-only",
				})
				.returning(),
		);

		await expectDbError(
			async () => {
				await db
					.update(loyaltyTransactions)
					.set({ reason: "edited" })
					.where(sql`${loyaltyTransactions.id} = ${entry.id}`);
			},
			{ errno: "P0001" },
		);

		await expectDbError(
			async () => {
				await db
					.delete(loyaltyTransactions)
					.where(sql`${loyaltyTransactions.id} = ${entry.id}`);
			},
			{ errno: "P0001" },
		);
	});
});

describe("seed", () => {
	test("is idempotent and produces the expected row counts", async () => {
		const counts = async () => ({
			branches: one(await db.select({ value: count() }).from(branches)).value,
			branchSettings: one(
				await db.select({ value: count() }).from(branchSettings),
			).value,
			categories: one(await db.select({ value: count() }).from(categories))
				.value,
			occasions: one(await db.select({ value: count() }).from(occasions)).value,
			products: one(await db.select({ value: count() }).from(products)).value,
			variants: one(await db.select({ value: count() }).from(productVariants))
				.value,
			inventory: one(await db.select({ value: count() }).from(inventory)).value,
			productOccasions: one(
				await db.select({ value: count() }).from(productOccasions),
			).value,
		});

		await seed(db);
		const first = await counts();

		await seed(db);
		const second = await counts();

		expect(first).toEqual({
			branches: 2,
			branchSettings: 2,
			categories: 5,
			occasions: 5,
			products: 6,
			variants: 12,
			inventory: 24,
			productOccasions: 13,
		});
		expect(second).toEqual(first);
	});
});
