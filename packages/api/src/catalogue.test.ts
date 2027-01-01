import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import { branches } from "@jamcas-boutique/db/schema/branches";
import {
	categories,
	occasions,
	productImages,
	productOccasions,
	products,
	productVariants,
} from "@jamcas-boutique/db/schema/catalogue";
import { inventory } from "@jamcas-boutique/db/schema/inventory";
import { saleItems, sales } from "@jamcas-boutique/db/schema/sales";
import { eq } from "drizzle-orm";

import {
	createBranch,
	createCaller,
	createTestDb,
	one,
	resetDatabase,
} from "./test-helpers";

const db = createTestDb();
const caller = createCaller(db);

afterAll(async () => {
	await resetDatabase(db);
	await db.$client.close();
});

beforeEach(async () => {
	await resetDatabase(db);
});

async function seedCatalogue() {
	const dresses = one(
		await db
			.insert(categories)
			.values({ name: "Dresses", slug: "dresses" })
			.returning(),
	);
	const tops = one(
		await db
			.insert(categories)
			.values({ name: "Tops", slug: "tops" })
			.returning(),
	);
	const wedding = one(
		await db
			.insert(occasions)
			.values({ name: "Wedding", slug: "wedding" })
			.returning(),
	);
	const casual = one(
		await db
			.insert(occasions)
			.values({ name: "Casual", slug: "casual" })
			.returning(),
	);

	const main = await createBranch(db, "Chuka Main");
	await db.insert(branches).values({ name: "Closed Branch", active: false });

	const dress = one(
		await db
			.insert(products)
			.values({
				styleNumber: "JB-DR-001",
				slug: "aurora-maxi-dress",
				name: "Aurora Maxi Dress",
				description: "Flowing emerald maxi dress",
				categoryId: dresses.id,
				basePriceMinor: 850_000,
			})
			.returning(),
	);
	const dressVariant = one(
		await db
			.insert(productVariants)
			.values({
				productId: dress.id,
				sku: "JB-DR-001-M-EMR",
				size: "M",
				colour: "Emerald",
			})
			.returning(),
	);
	await db.insert(productImages).values({
		productId: dress.id,
		publicId: "aurora-primary",
		secureUrl: "https://example.com/aurora.jpg",
		altText: "Aurora maxi dress",
		isPrimary: true,
	});
	await db
		.insert(productOccasions)
		.values({ productId: dress.id, occasionId: wedding.id });
	await db.insert(inventory).values({
		variantId: dressVariant.id,
		branchId: main.id,
		quantityOnHand: 5,
		quantityReserved: 2,
	});

	const retired = one(
		await db
			.insert(products)
			.values({
				styleNumber: "JB-OLD-001",
				slug: "retired-dress",
				name: "Retired Dress",
				categoryId: dresses.id,
				basePriceMinor: 100_000,
				active: false,
			})
			.returning(),
	);

	const blouse = one(
		await db
			.insert(products)
			.values({
				styleNumber: "JB-TP-001",
				slug: "silk-blouse",
				name: "Silk Blouse",
				description: "Ivory silk blouse",
				categoryId: tops.id,
				basePriceMinor: 380_000,
			})
			.returning(),
	);
	const blouseVariant = one(
		await db
			.insert(productVariants)
			.values({
				productId: blouse.id,
				sku: "JB-TP-001-M-IVY",
				size: "M",
				colour: "Ivory",
			})
			.returning(),
	);
	await db
		.insert(productOccasions)
		.values({ productId: blouse.id, occasionId: casual.id });

	return {
		dresses,
		tops,
		wedding,
		main,
		dress,
		dressVariant,
		retired,
		blouse,
		blouseVariant,
	};
}

describe("public catalogue", () => {
	test("lists active products only", async () => {
		const fixture = await seedCatalogue();

		const result = await caller.catalogue.listProducts({});

		expect(result.map((product) => product.id).sort()).toEqual(
			[fixture.dress.id, fixture.blouse.id].sort(),
		);
		expect(result.some((product) => product.id === fixture.retired.id)).toBe(
			false,
		);
	});

	test("filters by occasion slug", async () => {
		const fixture = await seedCatalogue();

		const result = await caller.catalogue.listProducts({
			occasionSlug: "wedding",
		});

		expect(result).toHaveLength(1);
		expect(result[0]?.id).toBe(fixture.dress.id);
		expect(result[0]?.occasions.map((occasion) => occasion.slug)).toEqual([
			"wedding",
		]);
	});

	test("filters by category slug", async () => {
		const fixture = await seedCatalogue();

		const result = await caller.catalogue.listProducts({
			categorySlug: "tops",
		});

		expect(result).toHaveLength(1);
		expect(result[0]?.id).toBe(fixture.blouse.id);
	});

	test("searches name, description and style number", async () => {
		const fixture = await seedCatalogue();

		const byName = await caller.catalogue.listProducts({ search: "Aurora" });
		expect(byName.map((product) => product.id)).toEqual([fixture.dress.id]);

		const byDescription = await caller.catalogue.listProducts({
			search: "emerald",
		});
		expect(byDescription.map((product) => product.id)).toEqual([
			fixture.dress.id,
		]);

		const byStyleNumber = await caller.catalogue.listProducts({
			search: "JB-TP-001",
		});
		expect(byStyleNumber.map((product) => product.id)).toEqual([
			fixture.blouse.id,
		]);
	});

	test("treats % and _ in search as literal characters", async () => {
		await seedCatalogue();

		const result = await caller.catalogue.listProducts({ search: "%" });

		expect(result).toEqual([]);
	});

	test("sorts by price and limits the row", async () => {
		const fixture = await seedCatalogue();

		const cheapest = await caller.catalogue.listProducts({
			sort: "price-asc",
		});
		expect(cheapest.map((product) => product.id)).toEqual([
			fixture.blouse.id,
			fixture.dress.id,
		]);

		const priciest = await caller.catalogue.listProducts({
			sort: "price-desc",
		});
		expect(priciest.map((product) => product.id)).toEqual([
			fixture.dress.id,
			fixture.blouse.id,
		]);

		const firstOnly = await caller.catalogue.listProducts({ limit: 1 });
		expect(firstOnly).toHaveLength(1);
	});

	test("ranks popular products by settled sales", async () => {
		const fixture = await seedCatalogue();
		const sale = one(
			await db
				.insert(sales)
				.values({
					reference: "SALE-POPULAR-1",
					idempotencyKey: "idem-popular-1",
					channel: "POS",
					branchId: fixture.main.id,
					status: "COMPLETED",
					subtotalMinor: 760_000,
					totalMinor: 760_000,
					amountPaidMinor: 760_000,
				})
				.returning(),
		);
		await db.insert(saleItems).values({
			saleId: sale.id,
			variantId: fixture.blouseVariant.id,
			quantity: 2,
			unitPriceMinor: 380_000,
			lineTotalMinor: 760_000,
			skuSnapshot: "JB-TP-001-M-IVY",
			productNameSnapshot: "Silk Blouse",
		});

		const popular = await caller.catalogue.listProducts({ sort: "popular" });

		expect(popular.map((product) => product.id)).toEqual([
			fixture.blouse.id,
			fixture.dress.id,
		]);
	});

	test("returns product detail by id, slug and legacy style number", async () => {
		const fixture = await seedCatalogue();

		const byId = await caller.catalogue.getProduct({ id: fixture.dress.id });
		expect(byId.name).toBe("Aurora Maxi Dress");
		expect(byId.category.slug).toBe("dresses");
		expect(byId.occasions.map((occasion) => occasion.slug)).toEqual([
			"wedding",
		]);
		expect(byId.images).toHaveLength(1);
		expect(byId.variants).toHaveLength(1);
		expect(byId.variants[0]?.sku).toBe("JB-DR-001-M-EMR");

		const bySlug = await caller.catalogue.getProduct({
			slug: "aurora-maxi-dress",
		});
		expect(bySlug.id).toBe(fixture.dress.id);
		expect(bySlug.slug).toBe("aurora-maxi-dress");

		// Old style-number links keep resolving, case-insensitively.
		const byStyleNumber = await caller.catalogue.getProduct({
			slug: "jb-dr-001",
		});
		expect(byStyleNumber.id).toBe(fixture.dress.id);
		expect(byStyleNumber.slug).toBe("aurora-maxi-dress");
	});

	test("does not expose an inactive product by id", async () => {
		const fixture = await seedCatalogue();

		await expect(
			caller.catalogue.getProduct({ id: fixture.retired.id }),
		).rejects.toMatchObject({ code: "NOT_FOUND" });
	});

	test("returns per-branch availability, or the sum when no branch is chosen", async () => {
		const fixture = await seedCatalogue();
		const annex = await createBranch(db, "Chuka Annex");
		await db.insert(inventory).values({
			variantId: fixture.dressVariant.id,
			branchId: annex.id,
			quantityOnHand: 6,
			quantityReserved: 1,
		});

		const withoutBranch = await caller.catalogue.getProduct({
			id: fixture.dress.id,
		});
		expect(withoutBranch.variants[0]?.availability).toEqual({
			branchId: null,
			onHand: 11,
			reserved: 3,
			available: 8,
			byBranch: [
				{ branchId: annex.id, branchName: "Chuka Annex", available: 5 },
				{
					branchId: fixture.main.id,
					branchName: "Chuka Main",
					available: 3,
				},
			],
		});

		const withBranch = await caller.catalogue.getProduct({
			id: fixture.dress.id,
			branchId: fixture.main.id,
		});
		expect(withBranch.variants[0]?.availability).toEqual({
			branchId: fixture.main.id,
			onHand: 5,
			reserved: 2,
			available: 3,
			byBranch: [
				{
					branchId: fixture.main.id,
					branchName: "Chuka Main",
					available: 3,
				},
			],
		});
	});

	test("rejects an inactive branch when availability is requested", async () => {
		await seedCatalogue();
		const closed = one(
			await db.select().from(branches).where(eq(branches.active, false)),
		);

		await expect(
			caller.catalogue.listProducts({ branchId: closed.id }),
		).rejects.toMatchObject({ code: "NOT_FOUND" });
	});

	test("lists active branches only", async () => {
		const fixture = await seedCatalogue();

		const result = await caller.catalogue.listBranches();

		expect(result.map((branch) => branch.id)).toEqual([fixture.main.id]);
	});

	test("lists categories and occasions", async () => {
		const fixture = await seedCatalogue();

		expect(
			(await caller.catalogue.listCategories()).map(
				(category) => category.slug,
			),
		).toEqual(["dresses", "tops"]);
		expect(
			(await caller.catalogue.listOccasions()).map((occasion) => occasion.slug),
		).toEqual(["casual", "wedding"]);
		expect(fixture.wedding.slug).toBe("wedding");
	});
});
