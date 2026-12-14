import type { Database } from "@jamcas-boutique/db";
import {
	categories,
	occasions,
	productOccasions,
	products,
	productVariants,
} from "@jamcas-boutique/db/schema/catalogue";
import { customerProfiles } from "@jamcas-boutique/db/schema/customers";
import { customerEvents } from "@jamcas-boutique/db/schema/engagement";
import { inventory } from "@jamcas-boutique/db/schema/inventory";
import {
	reservationItems,
	reservations,
} from "@jamcas-boutique/db/schema/reservations";
import { saleItems, sales } from "@jamcas-boutique/db/schema/sales";
import { and, asc, eq, gte, inArray, isNotNull, lt, sql } from "drizzle-orm";

import {
	findCustomerProfile,
	getOrCreateCustomerProfile,
} from "./customer-profile";
import { ServiceError } from "./errors";

/**
 * Engagement events, consent and explainable recommendations (FR-13;
 * E-001..E-004).
 *
 * Privacy rules:
 * - only signed-in customers are tracked, and every event hangs off their
 *   customer profile;
 * - opting out deletes existing events and stops new ones;
 * - search terms are normalised and capped, and nothing else is stored;
 * - recommendations never read measurements or infer sensitive attributes.
 */

export type CustomerEventType =
	(typeof customerEvents.$inferSelect)["eventType"];

/** Event kinds a client may record directly. Reservations/sales are server-side. */
export const CLIENT_EVENT_TYPES = [
	"PRODUCT_VIEW",
	"PRODUCT_SEARCH",
	"OCCASION_VIEW",
	"CATEGORY_VIEW",
] as const;

export type ClientEventType = (typeof CLIENT_EVENT_TYPES)[number];

export type RecordEventInput = {
	userId: string;
	eventType: ClientEventType;
	productId?: string | null;
	categoryId?: string | null;
	occasionId?: string | null;
	searchTerm?: string | null;
};

export type RecordEventResult = {
	recorded: boolean;
	reason?: "OPTED_OUT";
};

export type Consent = { optOut: boolean };

export type Recommendation = {
	productId: string;
	name: string;
	styleNumber: string;
	slug: string;
	priceMinor: number;
	reason: string;
};

const RETENTION_DAYS = 90;
const RECOMMENDATION_WINDOW_DAYS = 90;
const DAY_MS = 86_400_000;

/** Trim, lowercase, collapse whitespace and cap at the column limit. */
export function normalizeSearchTerm(term: string): string {
	return term.trim().toLowerCase().replace(/\s+/g, " ").slice(0, 100);
}

async function assertReferencedEntities(
	db: Database,
	input: {
		productId?: string | null;
		categoryId?: string | null;
		occasionId?: string | null;
	},
) {
	if (input.productId) {
		const [row] = await db
			.select({ id: products.id })
			.from(products)
			.where(eq(products.id, input.productId));
		if (!row) {
			throw new ServiceError("NOT_FOUND", "Product not found");
		}
	}
	if (input.categoryId) {
		const [row] = await db
			.select({ id: categories.id })
			.from(categories)
			.where(eq(categories.id, input.categoryId));
		if (!row) {
			throw new ServiceError("NOT_FOUND", "Category not found");
		}
	}
	if (input.occasionId) {
		const [row] = await db
			.select({ id: occasions.id })
			.from(occasions)
			.where(eq(occasions.id, input.occasionId));
		if (!row) {
			throw new ServiceError("NOT_FOUND", "Occasion not found");
		}
	}
}

/**
 * Record one event for a signed-in customer. Returns `recorded: false` (never
 * an error) when the customer has opted out, so the UI can stay silent.
 */
export async function record(
	db: Database,
	input: RecordEventInput,
): Promise<RecordEventResult> {
	if (!CLIENT_EVENT_TYPES.includes(input.eventType)) {
		throw new ServiceError(
			"BAD_REQUEST",
			"This event type cannot be recorded by the client",
		);
	}

	const profile = await getOrCreateCustomerProfile(db, input.userId);
	if (profile.engagementOptOut) {
		return { recorded: false, reason: "OPTED_OUT" };
	}

	await assertReferencedEntities(db, input);

	const searchTerm =
		input.searchTerm !== undefined && input.searchTerm !== null
			? normalizeSearchTerm(input.searchTerm)
			: null;
	if (input.eventType === "PRODUCT_SEARCH" && !searchTerm) {
		throw new ServiceError("BAD_REQUEST", "A search term is required");
	}

	await db.insert(customerEvents).values({
		customerProfileId: profile.id,
		eventType: input.eventType,
		productId: input.productId ?? null,
		categoryId: input.categoryId ?? null,
		occasionId: input.occasionId ?? null,
		searchTerm,
	});

	return { recorded: true };
}

/**
 * Record a reservation/sale lifecycle event when the profile already exists
 * and has not opted out. Used inside the owning service after it commits.
 */
export async function recordForProfile(
	db: Database,
	input: { customerProfileId: string; eventType: CustomerEventType },
): Promise<boolean> {
	const [profile] = await db
		.select({ optOut: customerProfiles.engagementOptOut })
		.from(customerProfiles)
		.where(eq(customerProfiles.id, input.customerProfileId));
	if (!profile || profile.optOut) {
		return false;
	}

	await db.insert(customerEvents).values({
		customerProfileId: input.customerProfileId,
		eventType: input.eventType,
	});
	return true;
}

/**
 * Best-effort variant for reservation/sale side effects: engagement tracking
 * must never break the business transaction it observes.
 */
export async function recordForProfileBestEffort(
	db: Database,
	input: { customerProfileId: string; eventType: CustomerEventType },
): Promise<void> {
	try {
		await recordForProfile(db, input);
	} catch {
		// Deliberately ignored: a lost analytics event is preferable to a
		// failed reservation or sale. Opt-out and consent still hold.
	}
}

/** The signed-in customer's consent switch. */
export async function getConsent(
	db: Database,
	userId: string,
): Promise<Consent> {
	const profile = await findCustomerProfile(db, userId);
	return { optOut: profile?.engagementOptOut ?? false };
}

/**
 * Set consent. Opting out also deletes the customer's existing events (E-003);
 * opting back in starts a fresh history.
 */
export async function setConsent(
	db: Database,
	input: { userId: string; optOut: boolean },
): Promise<Consent> {
	return await db.transaction(async (tx) => {
		const profile = await getOrCreateCustomerProfile(tx, input.userId);
		await tx
			.update(customerProfiles)
			.set({ engagementOptOut: input.optOut })
			.where(eq(customerProfiles.id, profile.id));
		if (input.optOut) {
			await tx
				.delete(customerEvents)
				.where(eq(customerEvents.customerProfileId, profile.id));
		}
		return { optOut: input.optOut };
	});
}

/**
 * Delete events older than the retention window (E-003). Only old rows are
 * touched, so the script is idempotent; returns the number deleted.
 */
export async function cleanupEvents(
	db: Database,
	options: { retentionDays?: number; now?: Date; batchSize?: number } = {},
): Promise<number> {
	const retentionDays = options.retentionDays ?? RETENTION_DAYS;
	if (!Number.isFinite(retentionDays) || retentionDays < 1) {
		throw new ServiceError("BAD_REQUEST", "Retention must be at least one day");
	}
	const batchSize = options.batchSize ?? 5000;
	const cutoff = new Date(
		(options.now ?? new Date()).getTime() - retentionDays * DAY_MS,
	);

	const expired = db
		.select({ id: customerEvents.id })
		.from(customerEvents)
		.where(lt(customerEvents.createdAt, cutoff))
		.limit(batchSize);

	const deleted = await db
		.delete(customerEvents)
		.where(inArray(customerEvents.id, expired))
		.returning({ id: customerEvents.id });
	return deleted.length;
}

/** Recency multiplier: this week 3, this month 2, this quarter 1. */
function recencyWeight(createdAt: Date, now: Date): number {
	const days = (now.getTime() - createdAt.getTime()) / DAY_MS;
	if (days <= 7) {
		return 3;
	}
	if (days <= 30) {
		return 2;
	}
	return 1;
}

function addWeight(map: Map<string, number>, key: string, weight: number) {
	map.set(key, (map.get(key) ?? 0) + weight);
}

/**
 * Explainable, rule-based recommendations (E-004).
 *
 * Signals: the last 90 days of engagement events, reservations and paid sale
 * items. Candidates are active products with available stock across branches
 * (on hand minus reserved). Purchased products are excluded, and every result
 * carries a human-readable reason. Ordering is deterministic: score, name, id.
 */
export async function getRecommendations(
	db: Database,
	input: { userId: string; limit?: number },
): Promise<Recommendation[]> {
	const limit = input.limit ?? 6;
	if (!Number.isInteger(limit) || limit < 1 || limit > 20) {
		throw new ServiceError("BAD_REQUEST", "Limit must be between 1 and 20");
	}

	const now = new Date();
	const since = new Date(now.getTime() - RECOMMENDATION_WINDOW_DAYS * DAY_MS);
	const profile = await findCustomerProfile(db, input.userId);

	const productViewWeights = new Map<string, number>();
	const occasionViewWeights = new Map<string, number>();
	const categoryViewWeights = new Map<string, number>();
	const searchTerms: string[] = [];
	const reservedProductIds = new Set<string>();
	const purchasedProductIds = new Set<string>();

	if (profile) {
		const events = await db
			.select()
			.from(customerEvents)
			.where(
				and(
					eq(customerEvents.customerProfileId, profile.id),
					gte(customerEvents.createdAt, since),
				),
			)
			.orderBy(asc(customerEvents.createdAt), asc(customerEvents.id));

		for (const event of events) {
			const weight = recencyWeight(event.createdAt, now);
			if (event.eventType === "PRODUCT_VIEW" && event.productId) {
				addWeight(productViewWeights, event.productId, weight);
			} else if (event.eventType === "OCCASION_VIEW" && event.occasionId) {
				addWeight(occasionViewWeights, event.occasionId, weight);
			} else if (event.eventType === "CATEGORY_VIEW" && event.categoryId) {
				addWeight(categoryViewWeights, event.categoryId, weight);
			} else if (event.eventType === "PRODUCT_SEARCH" && event.searchTerm) {
				searchTerms.push(event.searchTerm);
			}
		}

		const reserved = await db
			.select({ productId: productVariants.productId })
			.from(reservationItems)
			.innerJoin(
				reservations,
				eq(reservations.id, reservationItems.reservationId),
			)
			.innerJoin(
				productVariants,
				eq(productVariants.id, reservationItems.variantId),
			)
			.where(
				and(
					eq(reservations.customerProfileId, profile.id),
					gte(reservations.createdAt, since),
				),
			);
		for (const row of reserved) {
			reservedProductIds.add(row.productId);
		}

		const purchased = await db
			.select({ productId: productVariants.productId })
			.from(saleItems)
			.innerJoin(sales, eq(sales.id, saleItems.saleId))
			.innerJoin(productVariants, eq(productVariants.id, saleItems.variantId))
			.where(
				and(
					eq(sales.customerProfileId, profile.id),
					inArray(sales.status, ["PAID", "COMPLETED"]),
					gte(sales.createdAt, since),
				),
			);
		for (const row of purchased) {
			purchasedProductIds.add(row.productId);
		}
	}

	// A product is recommendable when the sum over branches of
	// (on hand - reserved) is positive.
	const stockRows = await db
		.select({
			productId: productVariants.productId,
			available: sql<number>`sum(${inventory.quantityOnHand} - ${inventory.quantityReserved})::int`,
		})
		.from(productVariants)
		.innerJoin(inventory, eq(inventory.variantId, productVariants.id))
		.groupBy(productVariants.productId);
	const availableByProduct = new Map(
		stockRows.map((row) => [row.productId, row.available]),
	);

	const catalogue = await db
		.select()
		.from(products)
		.where(eq(products.active, true))
		.orderBy(asc(products.name), asc(products.id));

	const occasionRows = await db
		.select({
			productId: productOccasions.productId,
			occasionId: occasions.id,
			name: occasions.name,
		})
		.from(productOccasions)
		.innerJoin(occasions, eq(occasions.id, productOccasions.occasionId))
		.orderBy(asc(productOccasions.productId), asc(occasions.id));
	const occasionIdsByProduct = new Map<string, string[]>();
	const occasionNameById = new Map<string, string>();
	for (const row of occasionRows) {
		const list = occasionIdsByProduct.get(row.productId) ?? [];
		list.push(row.occasionId);
		occasionIdsByProduct.set(row.productId, list);
		occasionNameById.set(row.occasionId, row.name);
	}

	const categoryRows = await db
		.select({ id: categories.id, name: categories.name })
		.from(categories)
		.orderBy(asc(categories.id));
	const categoryNameById = new Map(
		categoryRows.map((row) => [row.id, row.name]),
	);

	// Aggregate popularity across customers (opted-out events are deleted).
	const popularityRows = await db
		.select({
			productId: customerEvents.productId,
			total: sql<number>`count(*)::int`,
		})
		.from(customerEvents)
		.where(
			and(
				gte(customerEvents.createdAt, since),
				isNotNull(customerEvents.productId),
			),
		)
		.groupBy(customerEvents.productId);
	const popularityByProduct = new Map(
		popularityRows.map((row) => [row.productId, row.total]),
	);

	// Occasion affinity also flows from viewed products' occasions.
	const viewedOccasionWeights = new Map<string, number>();
	for (const [productId, weight] of productViewWeights) {
		for (const occasionId of occasionIdsByProduct.get(productId) ?? []) {
			addWeight(viewedOccasionWeights, occasionId, weight);
		}
	}

	type Scored = {
		product: (typeof catalogue)[number];
		score: number;
		reason: string;
		reasonPriority: number;
	};

	const scored: Scored[] = [];
	for (const product of catalogue) {
		if ((availableByProduct.get(product.id) ?? 0) <= 0) {
			continue;
		}
		if (purchasedProductIds.has(product.id)) {
			continue;
		}

		const popularity = popularityByProduct.get(product.id) ?? 0;
		let score = Math.min(popularity, 5);
		let reason = "Popular right now";
		let reasonPriority = 6;

		if (reservedProductIds.has(product.id)) {
			score += 20;
			if (reasonPriority > 1) {
				reason = "You reserved this style";
				reasonPriority = 1;
			}
		}

		const viewWeight = productViewWeights.get(product.id) ?? 0;
		if (viewWeight > 0) {
			score += 4 * viewWeight;
			if (reasonPriority > 2) {
				reason = "Because you viewed this style";
				reasonPriority = 2;
			}
		}

		for (const occasionId of occasionIdsByProduct.get(product.id) ?? []) {
			const occasionName = occasionNameById.get(occasionId) ?? "this";
			const direct = occasionViewWeights.get(occasionId) ?? 0;
			const indirect = viewedOccasionWeights.get(occasionId) ?? 0;
			if (direct > 0) {
				score += 5 * direct;
				if (reasonPriority > 3) {
					reason = `Because you browsed ${occasionName} styles`;
					reasonPriority = 3;
				}
			} else if (indirect > 0) {
				score += 2 * indirect;
				if (reasonPriority > 4 && popularity > 0) {
					reason = `Popular for ${occasionName} wear`;
					reasonPriority = 4;
				}
			}
		}

		const categoryWeight = categoryViewWeights.get(product.categoryId) ?? 0;
		if (categoryWeight > 0) {
			score += 3 * categoryWeight;
			if (reasonPriority > 4) {
				reason = `Because you browsed ${categoryNameById.get(product.categoryId) ?? "this category"}`;
				reasonPriority = 4;
			}
		}

		for (const term of searchTerms) {
			if (product.name.toLowerCase().includes(term)) {
				score += 5;
				if (reasonPriority > 5) {
					reason = `Matches your search for "${term}"`;
					reasonPriority = 5;
				}
			}
		}

		scored.push({ product, score, reason, reasonPriority });
	}

	scored.sort(
		(a, b) =>
			b.score - a.score ||
			a.product.name.localeCompare(b.product.name) ||
			a.product.id.localeCompare(b.product.id),
	);

	return scored.slice(0, limit).map(({ product, reason }) => ({
		productId: product.id,
		name: product.name,
		styleNumber: product.styleNumber,
		slug: product.slug,
		priceMinor: product.basePriceMinor,
		reason,
	}));
}
