import "varlock/auto-load";

import { ENV } from "./env";
import { createDb, type Database } from "./index";
import { branches, branchSettings } from "./schema/branches";
import {
	categories,
	occasions,
	productOccasions,
	products,
	productVariants,
} from "./schema/catalogue";
import { inventory } from "./schema/inventory";
import { loyaltyRules } from "./schema/loyalty";

/**
 * Deterministic development seed for the catalogue + inventory slice.
 *
 * Every row gets a stable UUID derived from its group and position, so the
 * script is idempotent: running it twice leaves the same rows and counts.
 * Inventory is inserted with `ON CONFLICT DO NOTHING` so an existing stock
 * count is never reset by re-seeding.
 */
const seedId = (group: number, index: number) =>
	`00000000-0000-4000-8000-${group.toString().padStart(4, "0")}${index
		.toString()
		.padStart(8, "0")}`;

const branchSeed = [
	{
		name: "Jamcas Boutique - Main Branch",
		address: "Chuka Lane, Chuka, Meru County",
		phone: "+254700000001",
	},
	{
		name: "Jamcas Boutique - Annex Branch",
		address: "Chuka Lane, Chuka, Meru County",
		phone: "+254700000002",
	},
] as const;

const categorySeed = [
	{ name: "Dresses", slug: "dresses", parentSlug: null },
	{ name: "Evening Dresses", slug: "evening-dresses", parentSlug: "dresses" },
	{ name: "Tops & Blouses", slug: "tops", parentSlug: null },
	{ name: "Trousers & Skirts", slug: "bottoms", parentSlug: null },
	{ name: "Jackets & Knitwear", slug: "jackets-knitwear", parentSlug: null },
	{ name: "Accessories", slug: "accessories", parentSlug: null },
	{
		name: "Handbags & Clutches",
		slug: "handbags-clutches",
		parentSlug: "accessories",
	},
	{ name: "Earrings", slug: "earrings", parentSlug: "accessories" },
	{
		name: "Necklaces & Bracelets",
		slug: "necklaces-bracelets",
		parentSlug: "accessories",
	},
	{
		name: "Scarves & Shawls",
		slug: "scarves-shawls",
		parentSlug: "accessories",
	},
	{ name: "Belts", slug: "belts", parentSlug: "accessories" },
	{
		name: "Hats, Fascinators & Hair",
		slug: "hats-fascinators-hair",
		parentSlug: "accessories",
	},
	{ name: "Shoes", slug: "shoes", parentSlug: null },
] as const;

const occasionSeed = [
	{ name: "Wedding", slug: "wedding" },
	{ name: "Church", slug: "church" },
	{ name: "Casual", slug: "casual" },
	{ name: "Office", slug: "office" },
	{ name: "Date Night", slug: "date-night" },
] as const;

const productSeed = [
	{
		styleNumber: "JB-DR-001",
		slug: "aurora-maxi-dress",
		name: "Aurora Maxi Dress",
		description: "Flowing emerald maxi dress with a fitted bodice.",
		categorySlug: "dresses",
		basePriceMinor: 850_000,
		variants: [
			{
				sku: "JB-DR-001-S-EMR",
				size: "S",
				colour: "Emerald",
				costMinor: 420_000,
			},
			{
				sku: "JB-DR-001-M-EMR",
				size: "M",
				colour: "Emerald",
				costMinor: 420_000,
			},
			{
				sku: "JB-DR-001-L-EMR",
				size: "L",
				colour: "Emerald",
				costMinor: 420_000,
			},
		],
	},
	{
		styleNumber: "JB-DR-002",
		slug: "linen-wrap-dress",
		name: "Linen Wrap Dress",
		description: "Breathable sand linen wrap dress for daytime wear.",
		categorySlug: "dresses",
		basePriceMinor: 620_000,
		variants: [
			{ sku: "JB-DR-002-S-SND", size: "S", colour: "Sand", costMinor: null },
			{ sku: "JB-DR-002-M-SND", size: "M", colour: "Sand", costMinor: null },
		],
	},
	{
		styleNumber: "JB-TP-001",
		slug: "silk-blouse",
		name: "Silk Blouse",
		description: "Ivory silk blouse with a soft collar.",
		categorySlug: "tops",
		basePriceMinor: 380_000,
		variants: [
			{
				sku: "JB-TP-001-S-IVY",
				size: "S",
				colour: "Ivory",
				costMinor: 180_000,
			},
			{
				sku: "JB-TP-001-M-IVY",
				size: "M",
				colour: "Ivory",
				costMinor: 180_000,
				priceOverrideMinor: 395_000,
			},
		],
	},
	{
		styleNumber: "JB-BT-001",
		slug: "high-waist-trousers",
		name: "High-Waist Trousers",
		description: "Tailored charcoal high-waist trousers.",
		categorySlug: "bottoms",
		basePriceMinor: 450_000,
		variants: [
			{
				sku: "JB-BT-001-M-CHR",
				size: "M",
				colour: "Charcoal",
				costMinor: null,
			},
			{
				sku: "JB-BT-001-L-CHR",
				size: "L",
				colour: "Charcoal",
				costMinor: null,
			},
		],
	},
	{
		styleNumber: "JB-AC-001",
		slug: "beaded-clutch",
		name: "Beaded Clutch",
		description: "Hand-beaded gold clutch for evening occasions.",
		categorySlug: "accessories",
		basePriceMinor: 250_000,
		variants: [
			{
				sku: "JB-AC-001-OS-GLD",
				size: "ONE SIZE",
				colour: "Gold",
				costMinor: null,
			},
		],
	},
	{
		styleNumber: "JB-AC-002",
		slug: "church-hat",
		name: "Church Hat",
		description: "Structured wide-brim hat for church and formal events.",
		categorySlug: "accessories",
		basePriceMinor: 180_000,
		variants: [
			{
				sku: "JB-AC-002-OS-BLK",
				size: "ONE SIZE",
				colour: "Black",
				costMinor: null,
			},
			{
				sku: "JB-AC-002-OS-NVY",
				size: "ONE SIZE",
				colour: "Navy",
				costMinor: null,
			},
		],
	},
] as const;

/** Product -> occasion links, so occasion browsing has real results in dev. */
const productOccasionSeed: Record<string, readonly string[]> = {
	"JB-DR-001": ["wedding", "church", "date-night"],
	"JB-DR-002": ["casual", "church"],
	"JB-TP-001": ["office", "church"],
	"JB-BT-001": ["office", "casual"],
	"JB-AC-001": ["wedding", "date-night"],
	"JB-AC-002": ["church", "wedding"],
};

export async function seed(db: Database) {
	await db.transaction(async (tx) => {
		const branchIds = branchSeed.map((_, index) => seedId(1, index));
		for (const [index, branch] of branchSeed.entries()) {
			const id = branchIds[index] ?? seedId(1, index);
			await tx
				.insert(branches)
				.values({ id, ...branch })
				.onConflictDoUpdate({
					target: branches.id,
					set: {
						name: branch.name,
						address: branch.address,
						phone: branch.phone,
					},
				});
		}

		// Branch operating defaults (R-001, R-003). Existing settings are never
		// reset by re-seeding, so local configuration survives.
		for (const [index] of branchSeed.entries()) {
			await tx
				.insert(branchSettings)
				.values({
					id: seedId(7, index),
					branchId: branchIds[index] ?? seedId(1, index),
					timezone: "Africa/Nairobi",
					openingTime: "09:00",
					closingTime: "18:00",
					closedWeekdays: [0],
					appointmentSlotMinutes: 45,
					fittingCapacity: 2,
					holdGraceMinutes: 30,
					pendingExpiryHours: 24,
					requiresReservationConfirmation: false,
					maxDiscountPercent: 10,
					onlineSaleHoldMinutes: 30,
				})
				.onConflictDoNothing();
		}

		const categoryIds = new Map<string, string>();
		for (const [index, category] of categorySeed.entries()) {
			const id = seedId(2, index);
			const parentId = category.parentSlug
				? (categoryIds.get(category.parentSlug) ?? null)
				: null;
			await tx
				.insert(categories)
				.values({ id, name: category.name, slug: category.slug, parentId })
				.onConflictDoUpdate({
					target: categories.id,
					set: { name: category.name, slug: category.slug, parentId },
				});
			categoryIds.set(category.slug, id);
		}

		for (const [index, occasion] of occasionSeed.entries()) {
			await tx
				.insert(occasions)
				.values({ id: seedId(3, index), ...occasion })
				.onConflictDoUpdate({
					target: occasions.id,
					set: { name: occasion.name, slug: occasion.slug },
				});
		}

		const occasionIds = new Map<string, string>(
			occasionSeed.map((occasion, index) => [occasion.slug, seedId(3, index)]),
		);

		let variantIndex = 0;
		for (const [productIndex, product] of productSeed.entries()) {
			const productId = seedId(4, productIndex);
			const categoryId = categoryIds.get(product.categorySlug);
			if (!categoryId) {
				throw new Error(
					`Seed category "${product.categorySlug}" is missing for ${product.styleNumber}`,
				);
			}
			await tx
				.insert(products)
				.values({
					id: productId,
					styleNumber: product.styleNumber,
					slug: product.slug,
					name: product.name,
					description: product.description,
					categoryId,
					basePriceMinor: product.basePriceMinor,
				})
				.onConflictDoUpdate({
					target: products.id,
					set: {
						styleNumber: product.styleNumber,
						slug: product.slug,
						name: product.name,
						description: product.description,
						categoryId,
						basePriceMinor: product.basePriceMinor,
					},
				});

			for (const variant of product.variants) {
				const variantId = seedId(5, variantIndex);
				await tx
					.insert(productVariants)
					.values({
						id: variantId,
						productId,
						sku: variant.sku,
						size: variant.size,
						colour: variant.colour,
						costMinor: variant.costMinor,
						priceOverrideMinor:
							"priceOverrideMinor" in variant
								? variant.priceOverrideMinor
								: null,
					})
					.onConflictDoUpdate({
						target: productVariants.id,
						set: {
							productId,
							sku: variant.sku,
							size: variant.size,
							colour: variant.colour,
							costMinor: variant.costMinor,
							priceOverrideMinor:
								"priceOverrideMinor" in variant
									? variant.priceOverrideMinor
									: null,
						},
					});

				for (const [branchIndex] of branchSeed.entries()) {
					await tx
						.insert(inventory)
						.values({
							id: seedId(6, variantIndex * branchSeed.length + branchIndex),
							variantId,
							branchId: branchIds[branchIndex] ?? seedId(1, branchIndex),
							quantityOnHand: 4 + (variantIndex % 3) + branchIndex,
							quantityReserved: branchIndex,
							reorderLevel: 3,
						})
						.onConflictDoNothing();
				}
				variantIndex += 1;
			}

			for (const occasionSlug of productOccasionSeed[product.styleNumber] ??
				[]) {
				const occasionId = occasionIds.get(occasionSlug);
				if (!occasionId) {
					throw new Error(
						`Seed occasion "${occasionSlug}" is missing for ${product.styleNumber}`,
					);
				}
				await tx
					.insert(productOccasions)
					.values({ productId, occasionId })
					.onConflictDoNothing();
			}
		}

		// Default loyalty policy (L-002). ON CONFLICT DO NOTHING keeps locally
		// tuned rates intact when the seed is re-run.
		await tx
			.insert(loyaltyRules)
			.values({
				id: seedId(8, 0),
				earnRatePointsPerHundred: 1,
				redeemValueMinorPerPoint: 100,
				minRedeemPoints: 100,
				maxRedeemPercent: 50,
				effectiveFrom: new Date("2026-01-01T00:00:00.000Z"),
			})
			.onConflictDoNothing();
	});
}

if (import.meta.main) {
	const db = createDb(ENV);
	try {
		await seed(db);
		console.log(
			`Seed complete: 2 branches, 2 branch settings, ${categorySeed.length} categories, 5 occasions, 6 products, 12 variants, 24 inventory rows, 13 product-occasion links.`,
		);
	} finally {
		await db.$client.close();
	}
}
