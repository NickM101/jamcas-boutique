import { defineRelationsPart, sql } from "drizzle-orm";
import {
	check,
	index,
	integer,
	pgEnum,
	pgTable,
	text,
	timestamp,
	unique,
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

/**
 * One persisted recommendation computation for a customer (E-004). Runs are
 * reused until `expiresAt`, and are invalidated when new engagement data
 * arrives. `algorithmVersion` makes a scoring change force a recompute.
 */
export const recommendationRuns = pgTable(
	"recommendation_runs",
	{
		id: primaryId(),
		customerProfileId: uuid("customer_profile_id")
			.notNull()
			.references(() => customerProfiles.id, { onDelete: "cascade" }),
		algorithmVersion: text("algorithm_version").notNull(),
		generatedAt: timestamp("generated_at", { withTimezone: true })
			.defaultNow()
			.notNull(),
		expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
		createdAt: timestamp("created_at", { withTimezone: true })
			.defaultNow()
			.notNull(),
	},
	(table) => [
		index("recommendation_runs_customer_expiry_idx").on(
			table.customerProfileId,
			table.expiresAt,
		),
		check(
			"recommendation_runs_expiry_check",
			sql`${table.expiresAt} > ${table.generatedAt}`,
		),
	],
);

/**
 * Ranked, explainable rows of one recommendation run. The stored `reason` is
 * exactly what the customer was shown, so a cached run stays explainable.
 * Products are restricted rather than deleted while a run references them.
 */
export const productRecommendations = pgTable(
	"product_recommendations",
	{
		id: primaryId(),
		runId: uuid("run_id")
			.notNull()
			.references(() => recommendationRuns.id, { onDelete: "cascade" }),
		productId: uuid("product_id")
			.notNull()
			.references(() => products.id, { onDelete: "restrict" }),
		score: integer("score").notNull(),
		reason: text("reason").notNull(),
		rank: integer("rank").notNull(),
	},
	(table) => [
		unique("product_recommendations_run_product_key").on(
			table.runId,
			table.productId,
		),
		unique("product_recommendations_run_rank_key").on(table.runId, table.rank),
		index("product_recommendations_product_idx").on(table.productId),
		check("product_recommendations_rank_check", sql`${table.rank} > 0`),
		check(
			"product_recommendations_reason_check",
			sql`char_length(btrim(${table.reason})) > 0`,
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
		recommendationRuns,
		productRecommendations,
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
			recommendationRuns: r.many.recommendationRuns({
				from: r.customerProfiles.id,
				to: r.recommendationRuns.customerProfileId,
			}),
		},
		recommendationRuns: {
			customerProfile: r.one.customerProfiles({
				from: r.recommendationRuns.customerProfileId,
				to: r.customerProfiles.id,
			}),
			recommendations: r.many.productRecommendations({
				from: r.recommendationRuns.id,
				to: r.productRecommendations.runId,
			}),
		},
		productRecommendations: {
			run: r.one.recommendationRuns({
				from: r.productRecommendations.runId,
				to: r.recommendationRuns.id,
			}),
			product: r.one.products({
				from: r.productRecommendations.productId,
				to: r.products.id,
			}),
		},
	}),
);
