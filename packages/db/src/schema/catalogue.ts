import { defineRelationsPart, sql } from "drizzle-orm";
import {
	boolean,
	check,
	foreignKey,
	index,
	integer,
	pgEnum,
	pgTable,
	primaryKey,
	text,
	uniqueIndex,
	uuid,
} from "drizzle-orm/pg-core";

import {
	money,
	moneyNullable,
	nonNegativeCheck,
	primaryId,
	timestamps,
} from "./columns";

/**
 * How a variant's stock is tracked (U-001): a quantity projection, or one
 * `garment_units` row per physical garment. It lives beside the catalogue
 * because `product_variants` owns the column.
 */
export const trackingModeEnum = pgEnum("tracking_mode", [
	"QUANTITY",
	"SERIALIZED",
]);

export const categories = pgTable(
	"categories",
	{
		id: primaryId(),
		name: text("name").notNull(),
		slug: text("slug").notNull().unique(),
		description: text("description"),
		parentId: uuid("parent_id"),
		/** Referenced categories are deactivated, never deleted (A-003). */
		active: boolean("active").notNull().default(true),
		...timestamps(),
	},
	(table) => [
		index("categories_parent_idx").on(table.parentId),
		foreignKey({
			columns: [table.parentId],
			foreignColumns: [table.id],
			name: "categories_parent_id_categories_id_fkey",
		}).onDelete("restrict"),
	],
);

export const occasions = pgTable("occasions", {
	id: primaryId(),
	name: text("name").notNull(),
	slug: text("slug").notNull().unique(),
	description: text("description"),
	/** Referenced occasions are deactivated, never deleted (A-003). */
	active: boolean("active").notNull().default(true),
	...timestamps(),
});

export const products = pgTable(
	"products",
	{
		id: primaryId(),
		styleNumber: text("style_number").notNull().unique(),
		/** Canonical public URL identifier; legacy style-number links redirect. */
		slug: text("slug").notNull().unique(),
		name: text("name").notNull(),
		description: text("description"),
		categoryId: uuid("category_id")
			.notNull()
			.references(() => categories.id, { onDelete: "restrict" }),
		basePriceMinor: money("base_price_minor"),
		active: boolean("active").notNull().default(true),
		...timestamps(),
	},
	(table) => [
		index("products_category_idx").on(table.categoryId),
		index("products_active_idx").on(table.active),
		nonNegativeCheck("products_base_price_minor_check", table.basePriceMinor),
		check(
			"products_slug_format_check",
			sql`char_length(${table.slug}) between 1 and 120 and ${table.slug} ~ '^[a-z0-9]+(-[a-z0-9]+)*$'`,
		),
	],
);

export const productVariants = pgTable(
	"product_variants",
	{
		id: primaryId(),
		productId: uuid("product_id")
			.notNull()
			.references(() => products.id, { onDelete: "cascade" }),
		sku: text("sku").notNull().unique(),
		size: text("size"),
		colour: text("colour"),
		priceOverrideMinor: moneyNullable("price_override_minor"),
		costMinor: moneyNullable("cost_minor"),
		/** Serialized variants get one garment unit per physical item (U-001). */
		trackingMode: trackingModeEnum("tracking_mode")
			.notNull()
			.default("QUANTITY"),
		/** Next sequence number used by generated unit serials (U-006). */
		nextUnitSequence: integer("next_unit_sequence").notNull().default(1),
		active: boolean("active").notNull().default(true),
		...timestamps(),
	},
	(table) => [
		index("product_variants_product_idx").on(table.productId),
		nonNegativeCheck(
			"product_variants_price_override_minor_check",
			table.priceOverrideMinor,
		),
		nonNegativeCheck("product_variants_cost_minor_check", table.costMinor),
		check(
			"product_variants_next_unit_sequence_check",
			sql`${table.nextUnitSequence} > 0`,
		),
	],
);

export const productImages = pgTable(
	"product_images",
	{
		id: primaryId(),
		productId: uuid("product_id")
			.notNull()
			.references(() => products.id, { onDelete: "cascade" }),
		publicId: text("public_id").notNull().unique(),
		secureUrl: text("secure_url").notNull(),
		altText: text("alt_text"),
		sortOrder: integer("sort_order").notNull().default(0),
		isPrimary: boolean("is_primary").notNull().default(false),
		...timestamps(),
	},
	(table) => [
		index("product_images_product_sort_idx").on(
			table.productId,
			table.sortOrder,
		),
		uniqueIndex("product_images_primary_per_product_idx")
			.on(table.productId)
			.where(sql`${table.isPrimary}`),
	],
);

export const productOccasions = pgTable(
	"product_occasions",
	{
		productId: uuid("product_id")
			.notNull()
			.references(() => products.id, { onDelete: "cascade" }),
		occasionId: uuid("occasion_id")
			.notNull()
			.references(() => occasions.id, { onDelete: "cascade" }),
	},
	(table) => [
		primaryKey({ columns: [table.productId, table.occasionId] }),
		index("product_occasions_occasion_idx").on(table.occasionId),
	],
);

export const catalogueRelations = defineRelationsPart(
	{
		categories,
		occasions,
		products,
		productVariants,
		productImages,
		productOccasions,
	},
	(r) => ({
		products: {
			category: r.one.categories({
				from: r.products.categoryId,
				to: r.categories.id,
			}),
			variants: r.many.productVariants({
				from: r.products.id,
				to: r.productVariants.productId,
			}),
			images: r.many.productImages({
				from: r.products.id,
				to: r.productImages.productId,
			}),
			occasions: r.many.productOccasions({
				from: r.products.id,
				to: r.productOccasions.productId,
			}),
		},
		productVariants: {
			product: r.one.products({
				from: r.productVariants.productId,
				to: r.products.id,
			}),
		},
		productImages: {
			product: r.one.products({
				from: r.productImages.productId,
				to: r.products.id,
			}),
		},
		productOccasions: {
			product: r.one.products({
				from: r.productOccasions.productId,
				to: r.products.id,
			}),
			occasion: r.one.occasions({
				from: r.productOccasions.occasionId,
				to: r.occasions.id,
			}),
		},
	}),
);
