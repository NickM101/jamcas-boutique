import type { Database } from "@jamcas-boutique/db";
import {
	categories,
	occasions,
	productImages,
	productOccasions,
	products,
	productVariants,
} from "@jamcas-boutique/db/schema/catalogue";
import { and, count, eq, ilike, inArray, or, type SQL, sql } from "drizzle-orm";

import { ServiceError } from "../errors";
import { slugify } from "../slug";
import { recordAudit } from "./audit";
import {
	auditValue,
	isUniqueViolation,
	likePattern,
	pgFailure,
	type Transaction,
} from "./shared";

/* ------------------------------------------------------------------ */
/* Products                                                            */
/* ------------------------------------------------------------------ */

export type ListProductsInput = {
	search?: string;
	categoryId?: string;
	active?: boolean;
	limit: number;
	offset: number;
};

export async function listProducts(db: Database, input: ListProductsInput) {
	const conditions: SQL[] = [];
	if (input.active !== undefined) {
		conditions.push(eq(products.active, input.active));
	}
	if (input.categoryId) {
		conditions.push(eq(products.categoryId, input.categoryId));
	}
	if (input.search) {
		const pattern = likePattern(input.search);
		conditions.push(
			or(
				ilike(products.name, pattern),
				ilike(products.styleNumber, pattern),
				ilike(products.description, pattern),
			) as SQL,
		);
	}
	const where = conditions.length ? and(...conditions) : undefined;

	const [rows, total] = await Promise.all([
		db
			.select({ product: products, category: categories })
			.from(products)
			.innerJoin(categories, eq(categories.id, products.categoryId))
			.where(where)
			.orderBy(products.name, products.styleNumber)
			.limit(input.limit)
			.offset(input.offset),
		db.select({ value: count() }).from(products).where(where),
	]);

	return {
		items: rows.map((row) => ({ ...row.product, category: row.category })),
		total: total[0]?.value ?? 0,
	};
}

/** Admin product detail: variants, ordered images and occasions included. */
export async function getProduct(db: Database, productId: string) {
	const [row] = await db
		.select({ product: products, category: categories })
		.from(products)
		.innerJoin(categories, eq(categories.id, products.categoryId))
		.where(eq(products.id, productId));

	if (!row) {
		throw new ServiceError("NOT_FOUND", "Product not found");
	}

	const [variants, images, occasionRows] = await Promise.all([
		db
			.select()
			.from(productVariants)
			.where(eq(productVariants.productId, productId))
			.orderBy(productVariants.sku),
		db
			.select()
			.from(productImages)
			.where(eq(productImages.productId, productId))
			.orderBy(productImages.sortOrder, productImages.createdAt),
		db
			.select({ occasion: occasions })
			.from(productOccasions)
			.innerJoin(occasions, eq(occasions.id, productOccasions.occasionId))
			.where(eq(productOccasions.productId, productId))
			.orderBy(occasions.name),
	]);

	return {
		...row.product,
		category: row.category,
		variants,
		images,
		occasions: occasionRows.map((occasionRow) => occasionRow.occasion),
	};
}

async function assertCategory(tx: Transaction, categoryId: string) {
	const [category] = await tx
		.select({ id: categories.id })
		.from(categories)
		.where(eq(categories.id, categoryId));
	if (!category) {
		throw new ServiceError("NOT_FOUND", "Category not found");
	}
}

async function assertOccasions(tx: Transaction, occasionIds: string[]) {
	if (occasionIds.length === 0) {
		return;
	}
	const rows = await tx
		.select({ id: occasions.id })
		.from(occasions)
		.where(inArray(occasions.id, occasionIds));
	if (rows.length !== new Set(occasionIds).size) {
		throw new ServiceError("NOT_FOUND", "One or more occasions were not found");
	}
}

export type CreateProductInput = {
	styleNumber: string;
	slug?: string;
	name: string;
	description?: string | null;
	categoryId?: string;
	basePriceMinor: number;
	occasionIds?: string[];
	active?: boolean;
	actorUserId: string;
};

/**
 * Resolve the public slug: use the provided one, otherwise derive it from the
 * name (falling back to the style number for names without latin characters).
 */
function resolveProductSlug(input: {
	slug?: string;
	name: string;
	styleNumber: string;
}): string {
	if (input.slug !== undefined) {
		const slug = slugify(input.slug);
		if (!slug) {
			throw new ServiceError(
				"BAD_REQUEST",
				"Enter a slug using lowercase letters, numbers and hyphens",
			);
		}
		return slug;
	}

	const slug = slugify(input.name) || slugify(input.styleNumber);
	if (!slug) {
		throw new ServiceError(
			"BAD_REQUEST",
			"Enter a slug using lowercase letters, numbers and hyphens",
		);
	}
	return slug;
}

/** Map a product unique violation to the field the admin user must fix. */
function productUniqueError(error: unknown): never {
	const constraint = pgFailure(error)?.constraint;
	if (constraint === "products_slug_key") {
		throw new ServiceError(
			"CONFLICT",
			"That slug is already in use. Choose another.",
		);
	}
	if (constraint === "products_style_number_key") {
		throw new ServiceError("CONFLICT", "Style number already exists");
	}
	throw error;
}

export async function createProduct(db: Database, input: CreateProductInput) {
	// The catalogue schema requires every product to belong to a category.
	if (!input.categoryId) {
		throw new ServiceError("BAD_REQUEST", "A category is required");
	}
	const slug = resolveProductSlug(input);

	try {
		return await db.transaction(async (tx) => {
			await assertCategory(tx, input.categoryId as string);
			await assertOccasions(tx, input.occasionIds ?? []);

			const [product] = await tx
				.insert(products)
				.values({
					styleNumber: input.styleNumber,
					slug,
					name: input.name,
					description: input.description ?? null,
					categoryId: input.categoryId as string,
					basePriceMinor: input.basePriceMinor,
					active: input.active ?? true,
				})
				.returning();
			if (!product) {
				throw new ServiceError("CONFLICT", "Product could not be created");
			}

			if (input.occasionIds?.length) {
				await tx.insert(productOccasions).values(
					[...new Set(input.occasionIds)].map((occasionId) => ({
						productId: product.id,
						occasionId,
					})),
				);
			}

			await recordAudit(tx, {
				actorUserId: input.actorUserId,
				action: "product.create",
				entityType: "product",
				entityId: product.id,
				after: auditValue(product),
			});

			return product;
		});
	} catch (error) {
		if (isUniqueViolation(error)) {
			productUniqueError(error);
		}
		throw error;
	}
}

export type UpdateProductInput = {
	productId: string;
	styleNumber?: string;
	slug?: string;
	name?: string;
	description?: string | null;
	categoryId?: string;
	basePriceMinor?: number;
	occasionIds?: string[];
	actorUserId: string;
};

export async function updateProduct(db: Database, input: UpdateProductInput) {
	try {
		return await db.transaction(async (tx) => {
			const [existing] = await tx
				.select()
				.from(products)
				.where(eq(products.id, input.productId))
				.for("update");
			if (!existing) {
				throw new ServiceError("NOT_FOUND", "Product not found");
			}
			if (input.categoryId) {
				await assertCategory(tx, input.categoryId);
			}
			if (input.occasionIds) {
				await assertOccasions(tx, input.occasionIds);
			}

			const [updated] = await tx
				.update(products)
				.set({
					styleNumber: input.styleNumber ?? existing.styleNumber,
					slug:
						input.slug === undefined
							? existing.slug
							: resolveProductSlug({
									slug: input.slug,
									name: input.name ?? existing.name,
									styleNumber: input.styleNumber ?? existing.styleNumber,
								}),
					name: input.name ?? existing.name,
					description:
						input.description === undefined
							? existing.description
							: input.description,
					categoryId: input.categoryId ?? existing.categoryId,
					basePriceMinor: input.basePriceMinor ?? existing.basePriceMinor,
				})
				.where(eq(products.id, input.productId))
				.returning();
			if (!updated) {
				throw new ServiceError("NOT_FOUND", "Product not found");
			}

			if (input.occasionIds) {
				await tx
					.delete(productOccasions)
					.where(eq(productOccasions.productId, input.productId));
				if (input.occasionIds.length) {
					await tx.insert(productOccasions).values(
						[...new Set(input.occasionIds)].map((occasionId) => ({
							productId: input.productId,
							occasionId,
						})),
					);
				}
			}

			await recordAudit(tx, {
				actorUserId: input.actorUserId,
				action: "product.update",
				entityType: "product",
				entityId: updated.id,
				before: auditValue(existing),
				after: auditValue(updated),
			});

			return updated;
		});
	} catch (error) {
		if (isUniqueViolation(error)) {
			productUniqueError(error);
		}
		throw error;
	}
}

export async function setProductActive(
	db: Database,
	input: { productId: string; active: boolean; actorUserId: string },
) {
	return await db.transaction(async (tx) => {
		const [existing] = await tx
			.select()
			.from(products)
			.where(eq(products.id, input.productId))
			.for("update");
		if (!existing) {
			throw new ServiceError("NOT_FOUND", "Product not found");
		}

		const [updated] = await tx
			.update(products)
			.set({ active: input.active })
			.where(eq(products.id, input.productId))
			.returning();
		if (!updated) {
			throw new ServiceError("NOT_FOUND", "Product not found");
		}

		await recordAudit(tx, {
			actorUserId: input.actorUserId,
			action: "product.setActive",
			entityType: "product",
			entityId: updated.id,
			before: { active: existing.active },
			after: { active: updated.active },
		});

		return updated;
	});
}

/* ------------------------------------------------------------------ */
/* Variants                                                            */
/* ------------------------------------------------------------------ */

async function getVariantOrThrow(tx: Transaction, variantId: string) {
	const [variant] = await tx
		.select()
		.from(productVariants)
		.where(eq(productVariants.id, variantId))
		.for("update");
	if (!variant) {
		throw new ServiceError("NOT_FOUND", "Variant not found");
	}
	return variant;
}

export type CreateVariantInput = {
	productId: string;
	sku: string;
	size?: string | null;
	colour?: string | null;
	priceOverrideMinor?: number | null;
	costMinor?: number | null;
	actorUserId: string;
};

export async function createVariant(db: Database, input: CreateVariantInput) {
	try {
		return await db.transaction(async (tx) => {
			const [product] = await tx
				.select({ id: products.id })
				.from(products)
				.where(eq(products.id, input.productId))
				.for("update");
			if (!product) {
				throw new ServiceError("NOT_FOUND", "Product not found");
			}

			const [variant] = await tx
				.insert(productVariants)
				.values({
					productId: input.productId,
					sku: input.sku,
					size: input.size ?? null,
					colour: input.colour ?? null,
					priceOverrideMinor: input.priceOverrideMinor ?? null,
					costMinor: input.costMinor ?? null,
				})
				.returning();
			if (!variant) {
				throw new ServiceError("CONFLICT", "Variant could not be created");
			}

			await recordAudit(tx, {
				actorUserId: input.actorUserId,
				action: "variant.create",
				entityType: "product_variant",
				entityId: variant.id,
				after: auditValue(variant),
			});

			return variant;
		});
	} catch (error) {
		if (isUniqueViolation(error)) {
			throw new ServiceError("CONFLICT", "SKU already exists");
		}
		throw error;
	}
}

export type UpdateVariantInput = {
	variantId: string;
	sku?: string;
	size?: string | null;
	colour?: string | null;
	priceOverrideMinor?: number | null;
	costMinor?: number | null;
	actorUserId: string;
};

export async function updateVariant(db: Database, input: UpdateVariantInput) {
	try {
		return await db.transaction(async (tx) => {
			const existing = await getVariantOrThrow(tx, input.variantId);

			const [updated] = await tx
				.update(productVariants)
				.set({
					sku: input.sku ?? existing.sku,
					size: input.size === undefined ? existing.size : input.size,
					colour: input.colour === undefined ? existing.colour : input.colour,
					priceOverrideMinor:
						input.priceOverrideMinor === undefined
							? existing.priceOverrideMinor
							: input.priceOverrideMinor,
					costMinor:
						input.costMinor === undefined
							? existing.costMinor
							: input.costMinor,
				})
				.where(eq(productVariants.id, input.variantId))
				.returning();
			if (!updated) {
				throw new ServiceError("NOT_FOUND", "Variant not found");
			}

			await recordAudit(tx, {
				actorUserId: input.actorUserId,
				action: "variant.update",
				entityType: "product_variant",
				entityId: updated.id,
				before: auditValue(existing),
				after: auditValue(updated),
			});

			return updated;
		});
	} catch (error) {
		if (isUniqueViolation(error)) {
			throw new ServiceError("CONFLICT", "SKU already exists");
		}
		throw error;
	}
}

export async function setVariantActive(
	db: Database,
	input: { variantId: string; active: boolean; actorUserId: string },
) {
	return await db.transaction(async (tx) => {
		const existing = await getVariantOrThrow(tx, input.variantId);
		const [updated] = await tx
			.update(productVariants)
			.set({ active: input.active })
			.where(eq(productVariants.id, input.variantId))
			.returning();
		if (!updated) {
			throw new ServiceError("NOT_FOUND", "Variant not found");
		}

		await recordAudit(tx, {
			actorUserId: input.actorUserId,
			action: "variant.setActive",
			entityType: "product_variant",
			entityId: updated.id,
			before: { active: existing.active },
			after: { active: updated.active },
		});

		return updated;
	});
}

/* ------------------------------------------------------------------ */
/* Images                                                              */
/* ------------------------------------------------------------------ */

async function lockProduct(tx: Transaction, productId: string) {
	const [product] = await tx
		.select({ id: products.id })
		.from(products)
		.where(eq(products.id, productId))
		.for("update");
	if (!product) {
		throw new ServiceError("NOT_FOUND", "Product not found");
	}
	return product;
}

export type AddProductImageInput = {
	productId: string;
	publicId: string;
	secureUrl: string;
	alt?: string | null;
	isPrimary?: boolean;
	actorUserId: string;
};

/**
 * Persist an already-uploaded product image. Serialised per product with a row
 * lock so the sort order and the single-primary invariant cannot race.
 */
export async function addProductImage(
	db: Database,
	input: AddProductImageInput,
) {
	try {
		return await db.transaction(async (tx) => {
			await lockProduct(tx, input.productId);

			const [existing] = await tx
				.select({
					total: count(),
					maxSort: sql<number>`coalesce(max(${productImages.sortOrder}), -1)`,
				})
				.from(productImages)
				.where(eq(productImages.productId, input.productId));

			const isFirst = (existing?.total ?? 0) === 0;
			const makePrimary = Boolean(input.isPrimary) || isFirst;
			if (makePrimary && !isFirst) {
				await tx
					.update(productImages)
					.set({ isPrimary: false })
					.where(eq(productImages.productId, input.productId));
			}

			const [image] = await tx
				.insert(productImages)
				.values({
					productId: input.productId,
					publicId: input.publicId,
					secureUrl: input.secureUrl,
					altText: input.alt ?? null,
					sortOrder: Number(existing?.maxSort ?? -1) + 1,
					isPrimary: makePrimary,
				})
				.returning();
			if (!image) {
				throw new ServiceError("CONFLICT", "Image could not be saved");
			}

			await recordAudit(tx, {
				actorUserId: input.actorUserId,
				action: "productImage.add",
				entityType: "product_image",
				entityId: image.id,
				after: auditValue(image),
			});

			return image;
		});
	} catch (error) {
		if (isUniqueViolation(error)) {
			throw new ServiceError("CONFLICT", "This image was already added");
		}
		throw error;
	}
}

async function loadImageForProduct(
	tx: Transaction,
	imageId: string,
): Promise<typeof productImages.$inferSelect> {
	const [image] = await tx
		.select()
		.from(productImages)
		.where(eq(productImages.id, imageId));
	if (!image) {
		throw new ServiceError("NOT_FOUND", "Image not found");
	}
	await lockProduct(tx, image.productId);
	return image;
}

export async function reorderProductImages(
	db: Database,
	input: { productId: string; imageIds: string[]; actorUserId: string },
) {
	return await db.transaction(async (tx) => {
		await lockProduct(tx, input.productId);
		const images = await tx
			.select({ id: productImages.id })
			.from(productImages)
			.where(eq(productImages.productId, input.productId));

		const expected = new Set(images.map((image) => image.id));
		const given = new Set(input.imageIds);
		const complete =
			input.imageIds.length === images.length &&
			given.size === input.imageIds.length &&
			[...given].every((id) => expected.has(id));
		if (!complete) {
			throw new ServiceError(
				"BAD_REQUEST",
				"imageIds must list every image of the product exactly once",
			);
		}

		for (const [index, imageId] of input.imageIds.entries()) {
			await tx
				.update(productImages)
				.set({ sortOrder: index })
				.where(eq(productImages.id, imageId));
		}

		await recordAudit(tx, {
			actorUserId: input.actorUserId,
			action: "productImage.reorder",
			entityType: "product",
			entityId: input.productId,
			before: { imageIds: images.map((image) => image.id) },
			after: { imageIds: input.imageIds },
		});

		return await tx
			.select()
			.from(productImages)
			.where(eq(productImages.productId, input.productId))
			.orderBy(productImages.sortOrder);
	});
}

export async function removeProductImage(
	db: Database,
	input: { imageId: string; actorUserId: string },
) {
	return await db.transaction(async (tx) => {
		const image = await loadImageForProduct(tx, input.imageId);

		await tx.delete(productImages).where(eq(productImages.id, image.id));

		let promoted: string | null = null;
		if (image.isPrimary) {
			const [next] = await tx
				.select({ id: productImages.id })
				.from(productImages)
				.where(eq(productImages.productId, image.productId))
				.orderBy(productImages.sortOrder)
				.limit(1);
			if (next) {
				await tx
					.update(productImages)
					.set({ isPrimary: true })
					.where(eq(productImages.id, next.id));
				promoted = next.id;
			}
		}

		await recordAudit(tx, {
			actorUserId: input.actorUserId,
			action: "productImage.remove",
			entityType: "product_image",
			entityId: image.id,
			before: auditValue(image),
			after: { promotedPrimaryImageId: promoted },
		});

		return { removedId: image.id, promotedPrimaryImageId: promoted };
	});
}

export async function setPrimaryProductImage(
	db: Database,
	input: { imageId: string; actorUserId: string },
) {
	return await db.transaction(async (tx) => {
		const image = await loadImageForProduct(tx, input.imageId);

		await tx
			.update(productImages)
			.set({ isPrimary: false })
			.where(eq(productImages.productId, image.productId));
		const [updated] = await tx
			.update(productImages)
			.set({ isPrimary: true })
			.where(eq(productImages.id, image.id))
			.returning();
		if (!updated) {
			throw new ServiceError("NOT_FOUND", "Image not found");
		}

		await recordAudit(tx, {
			actorUserId: input.actorUserId,
			action: "productImage.setPrimary",
			entityType: "product_image",
			entityId: updated.id,
			before: { isPrimary: image.isPrimary },
			after: { isPrimary: true },
		});

		return updated;
	});
}

/* ------------------------------------------------------------------ */
/* Categories                                                          */
/* ------------------------------------------------------------------ */

export async function listCategoriesAdmin(db: Database) {
	return await db.select().from(categories).orderBy(categories.name);
}

export type CreateCategoryInput = {
	name: string;
	slug: string;
	description?: string | null;
	parentId?: string | null;
	actorUserId: string;
};

async function assertCategoryParent(
	tx: Transaction,
	parentId: string | null | undefined,
	selfId?: string,
) {
	if (!parentId) {
		return;
	}
	if (parentId === selfId) {
		throw new ServiceError(
			"BAD_REQUEST",
			"A category cannot be its own parent",
		);
	}
	const [parent] = await tx
		.select({ id: categories.id })
		.from(categories)
		.where(eq(categories.id, parentId));
	if (!parent) {
		throw new ServiceError("NOT_FOUND", "Parent category not found");
	}
}

export async function createCategory(db: Database, input: CreateCategoryInput) {
	try {
		return await db.transaction(async (tx) => {
			await assertCategoryParent(tx, input.parentId);
			const [category] = await tx
				.insert(categories)
				.values({
					name: input.name,
					slug: input.slug,
					description: input.description ?? null,
					parentId: input.parentId ?? null,
				})
				.returning();
			if (!category) {
				throw new ServiceError("CONFLICT", "Category could not be created");
			}
			await recordAudit(tx, {
				actorUserId: input.actorUserId,
				action: "category.create",
				entityType: "category",
				entityId: category.id,
				after: auditValue(category),
			});
			return category;
		});
	} catch (error) {
		if (isUniqueViolation(error)) {
			throw new ServiceError("CONFLICT", "Category slug already exists");
		}
		throw error;
	}
}

export type UpdateCategoryInput = {
	categoryId: string;
	name?: string;
	slug?: string;
	description?: string | null;
	parentId?: string | null;
	actorUserId: string;
};

export async function updateCategory(db: Database, input: UpdateCategoryInput) {
	try {
		return await db.transaction(async (tx) => {
			const [existing] = await tx
				.select()
				.from(categories)
				.where(eq(categories.id, input.categoryId))
				.for("update");
			if (!existing) {
				throw new ServiceError("NOT_FOUND", "Category not found");
			}
			if (input.parentId !== undefined) {
				await assertCategoryParent(tx, input.parentId, input.categoryId);
			}

			const [updated] = await tx
				.update(categories)
				.set({
					name: input.name ?? existing.name,
					slug: input.slug ?? existing.slug,
					description:
						input.description === undefined
							? existing.description
							: input.description,
					parentId:
						input.parentId === undefined ? existing.parentId : input.parentId,
				})
				.where(eq(categories.id, input.categoryId))
				.returning();
			if (!updated) {
				throw new ServiceError("NOT_FOUND", "Category not found");
			}

			await recordAudit(tx, {
				actorUserId: input.actorUserId,
				action: "category.update",
				entityType: "category",
				entityId: updated.id,
				before: auditValue(existing),
				after: auditValue(updated),
			});

			return updated;
		});
	} catch (error) {
		if (isUniqueViolation(error)) {
			throw new ServiceError("CONFLICT", "Category slug already exists");
		}
		throw error;
	}
}

export async function setCategoryActive(
	db: Database,
	input: { categoryId: string; active: boolean; actorUserId: string },
) {
	return await db.transaction(async (tx) => {
		const [existing] = await tx
			.select()
			.from(categories)
			.where(eq(categories.id, input.categoryId))
			.for("update");
		if (!existing) {
			throw new ServiceError("NOT_FOUND", "Category not found");
		}
		const [updated] = await tx
			.update(categories)
			.set({ active: input.active })
			.where(eq(categories.id, input.categoryId))
			.returning();
		if (!updated) {
			throw new ServiceError("NOT_FOUND", "Category not found");
		}
		await recordAudit(tx, {
			actorUserId: input.actorUserId,
			action: "category.setActive",
			entityType: "category",
			entityId: updated.id,
			before: { active: existing.active },
			after: { active: updated.active },
		});
		return updated;
	});
}

/* ------------------------------------------------------------------ */
/* Occasions                                                           */
/* ------------------------------------------------------------------ */

export async function listOccasionsAdmin(db: Database) {
	return await db.select().from(occasions).orderBy(occasions.name);
}

export async function createOccasion(
	db: Database,
	input: {
		name: string;
		slug: string;
		description?: string | null;
		actorUserId: string;
	},
) {
	try {
		return await db.transaction(async (tx) => {
			const [occasion] = await tx
				.insert(occasions)
				.values({
					name: input.name,
					slug: input.slug,
					description: input.description ?? null,
				})
				.returning();
			if (!occasion) {
				throw new ServiceError("CONFLICT", "Occasion could not be created");
			}
			await recordAudit(tx, {
				actorUserId: input.actorUserId,
				action: "occasion.create",
				entityType: "occasion",
				entityId: occasion.id,
				after: auditValue(occasion),
			});
			return occasion;
		});
	} catch (error) {
		if (isUniqueViolation(error)) {
			throw new ServiceError("CONFLICT", "Occasion slug already exists");
		}
		throw error;
	}
}

export async function updateOccasion(
	db: Database,
	input: {
		occasionId: string;
		name?: string;
		slug?: string;
		description?: string | null;
		actorUserId: string;
	},
) {
	try {
		return await db.transaction(async (tx) => {
			const [existing] = await tx
				.select()
				.from(occasions)
				.where(eq(occasions.id, input.occasionId))
				.for("update");
			if (!existing) {
				throw new ServiceError("NOT_FOUND", "Occasion not found");
			}
			const [updated] = await tx
				.update(occasions)
				.set({
					name: input.name ?? existing.name,
					slug: input.slug ?? existing.slug,
					description:
						input.description === undefined
							? existing.description
							: input.description,
				})
				.where(eq(occasions.id, input.occasionId))
				.returning();
			if (!updated) {
				throw new ServiceError("NOT_FOUND", "Occasion not found");
			}
			await recordAudit(tx, {
				actorUserId: input.actorUserId,
				action: "occasion.update",
				entityType: "occasion",
				entityId: updated.id,
				before: auditValue(existing),
				after: auditValue(updated),
			});
			return updated;
		});
	} catch (error) {
		if (isUniqueViolation(error)) {
			throw new ServiceError("CONFLICT", "Occasion slug already exists");
		}
		throw error;
	}
}

export async function setOccasionActive(
	db: Database,
	input: { occasionId: string; active: boolean; actorUserId: string },
) {
	return await db.transaction(async (tx) => {
		const [existing] = await tx
			.select()
			.from(occasions)
			.where(eq(occasions.id, input.occasionId))
			.for("update");
		if (!existing) {
			throw new ServiceError("NOT_FOUND", "Occasion not found");
		}
		const [updated] = await tx
			.update(occasions)
			.set({ active: input.active })
			.where(eq(occasions.id, input.occasionId))
			.returning();
		if (!updated) {
			throw new ServiceError("NOT_FOUND", "Occasion not found");
		}
		await recordAudit(tx, {
			actorUserId: input.actorUserId,
			action: "occasion.setActive",
			entityType: "occasion",
			entityId: updated.id,
			before: { active: existing.active },
			after: { active: updated.active },
		});
		return updated;
	});
}
