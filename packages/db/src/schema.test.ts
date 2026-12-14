import "varlock/auto-load";

import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { count, sql } from "drizzle-orm";

import { ENV } from "./env";
import { createDb } from "./index";
import { user } from "./schema/auth";
import { branches, userRoles } from "./schema/branches";
import {
	categories,
	occasions,
	productImages,
	productOccasions,
	products,
	productVariants,
} from "./schema/catalogue";
import {
	inventory,
	stockMovements,
	stockTransferItems,
	stockTransfers,
} from "./schema/inventory";
import { seed } from "./seed";

const db = createDb(ENV);

beforeEach(async () => {
	await db.execute(sql`
		TRUNCATE TABLE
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

describe("catalogue constraints", () => {
	test("rejects a duplicate style number", async () => {
		const { category } = await createCatalogueFixture();

		await expectDbError(
			() =>
				db
					.insert(products)
					.values({
						styleNumber: "STY-001",
						name: "Duplicate style",
						categoryId: category.id,
						basePriceMinor: 100,
					})
					.returning(),
			{ errno: "23505", constraint: "products_style_number_key" },
		);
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

describe("seed", () => {
	test("is idempotent and produces the expected row counts", async () => {
		const counts = async () => ({
			branches: one(await db.select({ value: count() }).from(branches)).value,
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
