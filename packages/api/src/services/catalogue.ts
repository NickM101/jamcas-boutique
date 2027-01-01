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
import { saleItems, sales } from "@jamcas-boutique/db/schema/sales";
import {
	and,
	asc,
	desc,
	eq,
	exists,
	ilike,
	inArray,
	or,
	type SQL,
	sql,
} from "drizzle-orm";

import { ServiceError } from "./errors";

export const PRODUCT_SORTS = [
	"name",
	"newest",
	"price-asc",
	"price-desc",
	"popular",
] as const;
export type ProductSort = (typeof PRODUCT_SORTS)[number];

export type ProductFilters = {
	occasionSlug?: string;
	categorySlug?: string;
	search?: string;
	branchId?: string;
	sort?: ProductSort;
	/** Home-page rows ask for a small slice; omitted means the full list. */
	limit?: number;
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

type BranchAvailabilityRow = {
	branchId: string;
	branchName: string;
	quantityOnHand: number;
	quantityReserved: number;
};

/** Per-branch availability, busiest branch first. */
function toBranchAvailability(rows: BranchAvailabilityRow[]) {
	return rows
		.map((row) => ({
			branchId: row.branchId,
			branchName: row.branchName,
			available: Math.max(0, row.quantityOnHand - row.quantityReserved),
		}))
		.sort(
			(a, b) =>
				b.available - a.available || a.branchName.localeCompare(b.branchName),
		);
}

async function availabilityByVariant(
	db: Database,
	branchId: string,
	variantIds: string[],
) {
	const [branch] = await db
		.select({ id: branches.id, name: branches.name })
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
						branchId: inventory.branchId,
						branchName: branches.name,
						quantityOnHand: inventory.quantityOnHand,
						quantityReserved: inventory.quantityReserved,
					})
					.from(inventory)
					.innerJoin(branches, eq(branches.id, inventory.branchId))
					.where(
						and(
							eq(inventory.branchId, branchId),
							inArray(inventory.variantId, variantIds),
						),
					);

	const byVariant = Map.groupBy(rows, (row) => row.variantId);

	return (variantId: string) => {
		const variantRows = byVariant.get(variantId) ?? [];
		const byBranch = toBranchAvailability(variantRows);
		const onHand = variantRows.reduce(
			(sum, row) => sum + row.quantityOnHand,
			0,
		);
		const reserved = variantRows.reduce(
			(sum, row) => sum + row.quantityReserved,
			0,
		);
		return {
			branchId,
			onHand,
			reserved,
			available: byBranch.reduce((sum, row) => sum + row.available, 0),
			byBranch,
		};
	};
}

/**
 * Availability summed across every active branch. Storefront detail uses it
 * so customers see one stock answer without choosing a branch first.
 */
async function aggregateAvailabilityByVariant(
	db: Database,
	variantIds: string[],
) {
	const rows =
		variantIds.length === 0
			? []
			: await db
					.select({
						variantId: inventory.variantId,
						branchId: inventory.branchId,
						branchName: branches.name,
						quantityOnHand: inventory.quantityOnHand,
						quantityReserved: inventory.quantityReserved,
					})
					.from(inventory)
					.innerJoin(branches, eq(branches.id, inventory.branchId))
					.where(
						and(
							eq(branches.active, true),
							inArray(inventory.variantId, variantIds),
						),
					);

	const byVariant = Map.groupBy(rows, (row) => row.variantId);

	return (variantId: string) => {
		const variantRows = byVariant.get(variantId) ?? [];
		const byBranch = toBranchAvailability(variantRows);
		return {
			branchId: null,
			onHand: variantRows.reduce((sum, row) => sum + row.quantityOnHand, 0),
			reserved: variantRows.reduce((sum, row) => sum + row.quantityReserved, 0),
			available: byBranch.reduce((sum, row) => sum + row.available, 0),
			byBranch,
		};
	};
}

type ProductRow = { product: typeof products.$inferSelect };

async function enrichProducts(
	db: Database,
	rows: (ProductRow & { category: typeof categories.$inferSelect })[],
	branchId?: string,
	options: { aggregateAvailability?: boolean } = {},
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
		branchId !== undefined
			? await availabilityByVariant(
					db,
					branchId,
					variantRows.map((variant) => variant.id),
				)
			: options.aggregateAvailability
				? await aggregateAvailabilityByVariant(
						db,
						variantRows.map((variant) => variant.id),
					)
				: undefined;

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

/** Sale states that count as a completed sale for the popular ranking. */
const SOLD_STATUSES = ["PAID", "COMPLETED"] as const;

/**
 * Units sold per product, as a correlated subquery so the catalogue query
 * keeps its single row per product. Products with no sales rank last.
 */
const unitsSold = sql<number>`(
	select coalesce(sum(${saleItems.quantity}), 0)
	from ${saleItems}
	inner join ${productVariants} on ${productVariants.id} = ${saleItems.variantId}
	inner join ${sales} on ${sales.id} = ${saleItems.saleId}
	where ${productVariants.productId} = ${products.id}
		and ${sales.status} in (${sql.join(
			SOLD_STATUSES.map((status) => sql`${status}`),
			sql`, `,
		)})
)`;

function productOrder(sort: ProductSort | undefined) {
	switch (sort) {
		case "newest":
			return [desc(products.createdAt), products.name];
		case "price-asc":
			return [asc(products.basePriceMinor), products.name];
		case "price-desc":
			return [desc(products.basePriceMinor), products.name];
		case "popular":
			return [desc(unitsSold), products.name];
		default:
			return [products.name];
	}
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

	const query = db
		.select({ product: products, category: categories })
		.from(products)
		.innerJoin(categories, eq(categories.id, products.categoryId))
		.where(and(...conditions))
		.orderBy(...productOrder(filters.sort));

	const rows = await (filters.limit ? query.limit(filters.limit) : query);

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

	const [product] = await enrichProducts(db, [row], input.branchId, {
		aggregateAvailability: input.branchId === undefined,
	});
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
