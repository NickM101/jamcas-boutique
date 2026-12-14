import type { Database } from "@jamcas-boutique/db";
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
import {
	and,
	eq,
	exists,
	ilike,
	inArray,
	or,
	type SQL,
	sql,
} from "drizzle-orm";

import { ServiceError } from "./errors";

export type ProductFilters = {
	occasionSlug?: string;
	categorySlug?: string;
	search?: string;
	branchId?: string;
};

export type GetProductInput = {
	id?: string;
	slug?: string;
	branchId?: string;
};

function likePattern(term: string) {
	// Escape LIKE wildcards so a customer search stays a literal substring.
	return `%${term.replace(/[\\%_]/g, (match) => `\\${match}`)}%`;
}

async function availabilityByVariant(
	db: Database,
	branchId: string,
	variantIds: string[],
) {
	const [branch] = await db
		.select({ id: branches.id })
		.from(branches)
		.where(and(eq(branches.id, branchId), eq(branches.active, true)));
	if (!branch) {
		throw new ServiceError("NOT_FOUND", "Branch not found or inactive");
	}

	const rows =
		variantIds.length === 0
			? []
			: await db
					.select({
						variantId: inventory.variantId,
						quantityOnHand: inventory.quantityOnHand,
						quantityReserved: inventory.quantityReserved,
					})
					.from(inventory)
					.where(
						and(
							eq(inventory.branchId, branchId),
							inArray(inventory.variantId, variantIds),
						),
					);

	const byVariant = new Map(rows.map((row) => [row.variantId, row]));

	return (variantId: string) => {
		const row = byVariant.get(variantId);
		const onHand = row?.quantityOnHand ?? 0;
		const reserved = row?.quantityReserved ?? 0;
		return {
			branchId,
			onHand,
			reserved,
			available: Math.max(0, onHand - reserved),
		};
	};
}

type ProductRow = { product: typeof products.$inferSelect };

async function enrichProducts(
	db: Database,
	rows: (ProductRow & { category: typeof categories.$inferSelect })[],
	branchId?: string,
) {
	const productIds = rows.map((row) => row.product.id);

	const [variantRows, imageRows, occasionRows] =
		productIds.length === 0
			? [[], [], []]
			: await Promise.all([
					db
						.select()
						.from(productVariants)
						.where(inArray(productVariants.productId, productIds))
						.orderBy(productVariants.sku),
					db
						.select()
						.from(productImages)
						.where(inArray(productImages.productId, productIds))
						.orderBy(productImages.sortOrder, productImages.createdAt),
					db
						.select({
							productId: productOccasions.productId,
							occasion: occasions,
						})
						.from(productOccasions)
						.innerJoin(occasions, eq(occasions.id, productOccasions.occasionId))
						.where(inArray(productOccasions.productId, productIds))
						.orderBy(occasions.name),
				]);

	const variantsByProduct = Map.groupBy(
		variantRows,
		(variant) => variant.productId,
	);
	const imagesByProduct = Map.groupBy(imageRows, (image) => image.productId);
	const occasionsByProduct = Map.groupBy(occasionRows, (row) => row.productId);

	const availability =
		branchId === undefined
			? undefined
			: await availabilityByVariant(
					db,
					branchId,
					variantRows.map((variant) => variant.id),
				);

	return rows.map(({ product, category }) => ({
		...product,
		category,
		images: imagesByProduct.get(product.id) ?? [],
		occasions: (occasionsByProduct.get(product.id) ?? []).map(
			(row) => row.occasion,
		),
		variants: (variantsByProduct.get(product.id) ?? []).map((variant) => ({
			...variant,
			availability: availability ? availability(variant.id) : null,
		})),
	}));
}

/** Public catalogue listing: always active products only. */
export async function listProducts(db: Database, filters: ProductFilters) {
	const conditions = [eq(products.active, true)];

	if (filters.occasionSlug) {
		conditions.push(
			exists(
				db
					.select({ productId: productOccasions.productId })
					.from(productOccasions)
					.innerJoin(occasions, eq(occasions.id, productOccasions.occasionId))
					.where(
						and(
							eq(productOccasions.productId, products.id),
							eq(occasions.slug, filters.occasionSlug),
						),
					),
			),
		);
	}

	if (filters.categorySlug) {
		conditions.push(eq(categories.slug, filters.categorySlug));
	}

	if (filters.search) {
		const pattern = likePattern(filters.search);
		conditions.push(
			or(
				ilike(products.name, pattern),
				ilike(products.description, pattern),
				ilike(products.styleNumber, pattern),
			) as SQL,
		);
	}

	const rows = await db
		.select({ product: products, category: categories })
		.from(products)
		.innerJoin(categories, eq(categories.id, products.categoryId))
		.where(and(...conditions))
		.orderBy(products.name);

	return await enrichProducts(db, rows, filters.branchId);
}

/**
 * Product detail by id, slug or legacy style number. `slug` first matches the
 * canonical product slug, then falls back to the style number so old links
 * keep resolving.
 */
export async function getProduct(db: Database, input: GetProductInput) {
	if (Boolean(input.id) === Boolean(input.slug)) {
		throw new ServiceError("BAD_REQUEST", "Provide exactly one of id or slug");
	}

	const lookup = input.slug?.trim().toLowerCase();
	const conditions = [eq(products.active, true)];
	if (input.id) {
		conditions.push(eq(products.id, input.id));
	} else if (lookup) {
		conditions.push(
			or(
				eq(products.slug, lookup),
				sql`lower(${products.styleNumber}) = ${lookup}`,
			) as SQL,
		);
	}

	const [row] = await db
		.select({ product: products, category: categories })
		.from(products)
		.innerJoin(categories, eq(categories.id, products.categoryId))
		.where(and(...conditions))
		// A value that is one product's slug and another's style number resolves
		// to the canonical slug match.
		.orderBy(
			sql`case when ${products.slug} = ${lookup ?? ""} then 0 else 1 end`,
		);

	if (!row) {
		throw new ServiceError("NOT_FOUND", "Product not found");
	}

	const [product] = await enrichProducts(db, [row], input.branchId);
	if (!product) {
		throw new ServiceError("NOT_FOUND", "Product not found");
	}
	return product;
}

export async function listCategories(db: Database) {
	return await db
		.select()
		.from(categories)
		.where(eq(categories.active, true))
		.orderBy(categories.name);
}

export async function listOccasions(db: Database) {
	return await db
		.select()
		.from(occasions)
		.where(eq(occasions.active, true))
		.orderBy(occasions.name);
}

export async function listActiveBranches(db: Database) {
	return await db
		.select()
		.from(branches)
		.where(eq(branches.active, true))
		.orderBy(branches.name);
}
