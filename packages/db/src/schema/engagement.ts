import { defineRelationsPart, sql } from "drizzle-orm";
import {
	check,
	index,
	pgEnum,
	pgTable,
	text,
	timestamp,
	uuid,
} from "drizzle-orm/pg-core";

import { categories, occasions, products } from "./catalogue";
import { primaryId } from "./columns";
import { customerProfiles } from "./customers";

/**
 * Recorded customer engagement kinds (E-002, FR-13). There is no anonymous
 * tracking in MVP: every event belongs to a signed-in customer profile.
 */
export const customerEventType = pgEnum("customer_event_type", [
	"PRODUCT_VIEW",
	"PRODUCT_SEARCH",
	"OCCASION_VIEW",
	"CATEGORY_VIEW",
	"RESERVATION_CREATED",
	"SALE_COMPLETED",
]);

/**
 * Minimal engagement event (E-002). Entity references are optional and set
 * NULL when the referenced row is deleted, so history survives catalogue
 * changes without keeping deleted content alive. Deliberately no IP address,
 * user agent or free-form metadata; `searchTerm` is normalised and capped.
 */
export const customerEvents = pgTable(
	"customer_events",
	{
		id: primaryId(),
		customerProfileId: uuid("customer_profile_id")
			.notNull()
			.references(() => customerProfiles.id, { onDelete: "cascade" }),
		eventType: customerEventType("event_type").notNull(),
		productId: uuid("product_id").references(() => products.id, {
			onDelete: "set null",
		}),
		categoryId: uuid("category_id").references(() => categories.id, {
			onDelete: "set null",
		}),
		occasionId: uuid("occasion_id").references(() => occasions.id, {
			onDelete: "set null",
		}),
		searchTerm: text("search_term"),
		createdAt: timestamp("created_at", { withTimezone: true })
			.defaultNow()
			.notNull(),
	},
	(table) => [
		index("customer_events_customer_created_idx").on(
			table.customerProfileId,
			table.createdAt,
		),
		index("customer_events_product_idx").on(table.productId),
		index("customer_events_occasion_idx").on(table.occasionId),
		index("customer_events_category_idx").on(table.categoryId),
		check(
			"customer_events_search_term_length_check",
			sql`${table.searchTerm} IS NULL OR char_length(${table.searchTerm}) <= 100`,
		),
	],
);

export const engagementRelations = defineRelationsPart(
	{
		customerEvents,
		customerProfiles,
		products,
		categories,
		occasions,
	},
	(r) => ({
		customerEvents: {
			customerProfile: r.one.customerProfiles({
				from: r.customerEvents.customerProfileId,
				to: r.customerProfiles.id,
			}),
			product: r.one.products({
				from: r.customerEvents.productId,
				to: r.products.id,
			}),
			category: r.one.categories({
				from: r.customerEvents.categoryId,
				to: r.categories.id,
			}),
			occasion: r.one.occasions({
				from: r.customerEvents.occasionId,
				to: r.occasions.id,
			}),
		},
		customerProfiles: {
			events: r.many.customerEvents({
				from: r.customerProfiles.id,
				to: r.customerEvents.customerProfileId,
			}),
		},
	}),
);
