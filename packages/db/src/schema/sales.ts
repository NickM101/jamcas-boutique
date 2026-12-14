import { defineRelationsPart, sql } from "drizzle-orm";
import {
	bigint,
	check,
	index,
	integer,
	jsonb,
	pgEnum,
	pgTable,
	text,
	timestamp,
	unique,
	uuid,
} from "drizzle-orm/pg-core";

import { user } from "./auth";
import { branches } from "./branches";
import { productVariants } from "./catalogue";
import { money, primaryId, timestamps } from "./columns";
import { customerProfiles } from "./customers";

/** Where a sale was created: online checkout or in-store point of sale. */
export const saleChannel = pgEnum("sale_channel", ["ONLINE", "POS"]);

/** Sale lifecycle (S-005): PENDING_PAYMENT -> PAID -> COMPLETED, plus CANCELLED/EXPIRED. */
export const saleStatus = pgEnum("sale_status", [
	"PENDING_PAYMENT",
	"PAID",
	"COMPLETED",
	"CANCELLED",
	"EXPIRED",
]);

/**
 * POS methods are CASH/MPESA (S-003); online provider payments may be CARD.
 * LOYALTY is a tender settled from a customer's points balance (L-004).
 */
export const paymentMethod = pgEnum("payment_method", [
	"CASH",
	"MPESA",
	"CARD",
	"LOYALTY",
]);

export const paymentStatus = pgEnum("payment_status", [
	"PENDING",
	"SUCCEEDED",
	"FAILED",
]);

/** Processing state of a provider callback (S-009). */
export const paymentEventState = pgEnum("payment_event_state", [
	"RECEIVED",
	"PROCESSED",
	"IGNORED",
	"FAILED",
]);

/**
 * Unified sale aggregate for ONLINE and POS channels (database design §7).
 *
 * `amount_paid_minor` is a stored projection maintained in the same
 * transaction as successful payment rows (S-002); `balance_due_minor` is a
 * generated column so the balance can never drift from its inputs.
 */
export const sales = pgTable(
	"sales",
	{
		id: primaryId(),
		reference: text("reference").notNull().unique(),
		idempotencyKey: text("idempotency_key").notNull().unique(),
		channel: saleChannel("channel").notNull(),
		branchId: uuid("branch_id")
			.notNull()
			.references(() => branches.id, { onDelete: "restrict" }),
		customerProfileId: uuid("customer_profile_id").references(
			() => customerProfiles.id,
			{ onDelete: "restrict" },
		),
		createdByUserId: text("created_by_user_id").references(() => user.id, {
			onDelete: "set null",
		}),
		status: saleStatus("status").notNull().default("PENDING_PAYMENT"),
		subtotalMinor: money("subtotal_minor"),
		discountMinor: money("discount_minor").default(0),
		totalMinor: money("total_minor"),
		amountPaidMinor: money("amount_paid_minor").default(0),
		balanceDueMinor: bigint("balance_due_minor", { mode: "number" })
			.notNull()
			.generatedAlwaysAs(sql`total_minor - amount_paid_minor`),
		/** Points reserved for this sale's payment hold (L-004, online only). */
		loyaltyPointsRequested: integer("loyalty_points_requested")
			.notNull()
			.default(0),
		/** Redemption value of the requested points, in minor units. */
		loyaltyValueMinor: money("loyalty_value_minor").default(0),
		/**
		 * Priority fitting fee credited toward this sale (PR-001). It is tender,
		 * not a discount, and never earns loyalty points.
		 */
		priorityCreditMinor: money("priority_credit_minor").default(0),
		discountReason: text("discount_reason"),
		expiresAt: timestamp("expires_at", { withTimezone: true }),
		completedAt: timestamp("completed_at", { withTimezone: true }),
		cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
		notes: text("notes"),
		...timestamps(),
	},
	(table) => [
		check("sales_subtotal_minor_check", sql`${table.subtotalMinor} >= 0`),
		check("sales_discount_minor_check", sql`${table.discountMinor} >= 0`),
		check(
			"sales_discount_lte_subtotal_check",
			sql`${table.discountMinor} <= ${table.subtotalMinor}`,
		),
		check(
			"sales_total_check",
			sql`${table.totalMinor} = ${table.subtotalMinor} - ${table.discountMinor}`,
		),
		check("sales_amount_paid_minor_check", sql`${table.amountPaidMinor} >= 0`),
		// S-002: overpayment is rejected by the database, not only the service.
		check(
			"sales_amount_paid_lte_total_check",
			sql`${table.amountPaidMinor} <= ${table.totalMinor}`,
		),
		check(
			"sales_loyalty_points_requested_check",
			sql`${table.loyaltyPointsRequested} >= 0`,
		),
		check(
			"sales_loyalty_value_minor_check",
			sql`${table.loyaltyValueMinor} >= 0`,
		),
		check(
			"sales_loyalty_value_lte_total_check",
			sql`${table.loyaltyValueMinor} <= ${table.totalMinor}`,
		),
		check(
			"sales_priority_credit_minor_check",
			sql`${table.priorityCreditMinor} >= 0`,
		),
		check(
			"sales_priority_credit_lte_total_check",
			sql`${table.priorityCreditMinor} <= ${table.totalMinor}`,
		),
		index("sales_branch_status_created_idx").on(
			table.branchId,
			table.status,
			table.createdAt,
		),
		index("sales_customer_profile_idx").on(table.customerProfileId),
		index("sales_status_expires_idx").on(table.status, table.expiresAt),
	],
);

/**
 * Sale lines with price and product snapshots (FR-09). Historical prices are
 * preserved even when the variant or product changes later.
 */
export const saleItems = pgTable(
	"sale_items",
	{
		id: primaryId(),
		saleId: uuid("sale_id")
			.notNull()
			.references(() => sales.id, { onDelete: "cascade" }),
		variantId: uuid("variant_id")
			.notNull()
			.references(() => productVariants.id, { onDelete: "restrict" }),
		quantity: integer("quantity").notNull(),
		unitPriceMinor: money("unit_price_minor"),
		discountMinor: money("discount_minor").default(0),
		lineTotalMinor: money("line_total_minor"),
		skuSnapshot: text("sku_snapshot").notNull(),
		productNameSnapshot: text("product_name_snapshot").notNull(),
		sizeSnapshot: text("size_snapshot"),
		colourSnapshot: text("colour_snapshot"),
	},
	(table) => [
		unique("sale_items_sale_variant_key").on(table.saleId, table.variantId),
		check("sale_items_quantity_positive_check", sql`${table.quantity} > 0`),
		check(
			"sale_items_unit_price_minor_check",
			sql`${table.unitPriceMinor} >= 0`,
		),
		check("sale_items_discount_minor_check", sql`${table.discountMinor} >= 0`),
		check(
			"sale_items_discount_lte_line_check",
			sql`${table.discountMinor} <= ${table.unitPriceMinor} * ${table.quantity}`,
		),
		check(
			"sale_items_line_total_check",
			sql`${table.lineTotalMinor} = ${table.unitPriceMinor} * ${table.quantity} - ${table.discountMinor}`,
		),
		index("sale_items_variant_idx").on(table.variantId),
	],
);

/**
 * Append-only sale audit trail. Corrections are new rows; a trigger rejects
 * UPDATE and DELETE (see the append-only migration).
 */
export const saleStatusHistory = pgTable(
	"sale_status_history",
	{
		id: primaryId(),
		saleId: uuid("sale_id")
			.notNull()
			.references(() => sales.id, { onDelete: "cascade" }),
		fromStatus: saleStatus("from_status"),
		toStatus: saleStatus("to_status").notNull(),
		actorUserId: text("actor_user_id").references(() => user.id, {
			onDelete: "set null",
		}),
		reason: text("reason"),
		createdAt: timestamp("created_at", { withTimezone: true })
			.defaultNow()
			.notNull(),
	},
	(table) => [
		check(
			"sale_status_history_transition_check",
			sql`${table.fromStatus} IS DISTINCT FROM ${table.toStatus}`,
		),
		index("sale_status_history_sale_created_idx").on(
			table.saleId,
			table.createdAt,
		),
	],
);

/**
 * Payment records. Never edited or deleted (S-004); a future return slice adds
 * compensating rows. `idempotency_key` makes retried POS payments and provider
 * callbacks exactly-once.
 */
export const payments = pgTable(
	"payments",
	{
		id: primaryId(),
		saleId: uuid("sale_id")
			.notNull()
			.references(() => sales.id, { onDelete: "restrict" }),
		method: paymentMethod("method").notNull(),
		status: paymentStatus("status").notNull().default("PENDING"),
		amountMinor: money("amount_minor"),
		provider: text("provider"),
		providerReference: text("provider_reference"),
		idempotencyKey: text("idempotency_key").notNull().unique(),
		receivedByUserId: text("received_by_user_id").references(() => user.id, {
			onDelete: "set null",
		}),
		paidAt: timestamp("paid_at", { withTimezone: true }),
		createdAt: timestamp("created_at", { withTimezone: true })
			.defaultNow()
			.notNull(),
	},
	(table) => [
		// A provider reference can only settle one payment; NULL references
		// (manual POS payments) are not constrained by Postgres uniqueness.
		unique("payments_provider_reference_key").on(
			table.provider,
			table.providerReference,
		),
		check(
			"payments_amount_minor_positive_check",
			sql`${table.amountMinor} > 0`,
		),
		index("payments_sale_idx").on(table.saleId),
	],
);

/**
 * Raw provider callbacks with a dedupe key (S-009). The payload is kept for
 * reconciliation; processing state is updated on the same row.
 */
export const paymentEvents = pgTable(
	"payment_events",
	{
		id: primaryId(),
		provider: text("provider").notNull(),
		providerEventId: text("provider_event_id").notNull(),
		eventType: text("event_type"),
		saleId: uuid("sale_id").references(() => sales.id, {
			onDelete: "set null",
		}),
		payload: jsonb("payload"),
		state: paymentEventState("state").notNull().default("RECEIVED"),
		processedAt: timestamp("processed_at", { withTimezone: true }),
		error: text("error"),
		createdAt: timestamp("created_at", { withTimezone: true })
			.defaultNow()
			.notNull(),
	},
	(table) => [
		unique("payment_events_provider_event_key").on(
			table.provider,
			table.providerEventId,
		),
		index("payment_events_sale_idx").on(table.saleId),
	],
);

export const salesRelations = defineRelationsPart(
	{
		sales,
		saleItems,
		saleStatusHistory,
		payments,
		paymentEvents,
		branches,
		customerProfiles,
		productVariants,
		user,
	},
	(r) => ({
		sales: {
			branch: r.one.branches({
				from: r.sales.branchId,
				to: r.branches.id,
			}),
			customerProfile: r.one.customerProfiles({
				from: r.sales.customerProfileId,
				to: r.customerProfiles.id,
			}),
			createdByUser: r.one.user({
				from: r.sales.createdByUserId,
				to: r.user.id,
			}),
			items: r.many.saleItems({
				from: r.sales.id,
				to: r.saleItems.saleId,
			}),
			statusHistory: r.many.saleStatusHistory({
				from: r.sales.id,
				to: r.saleStatusHistory.saleId,
			}),
			payments: r.many.payments({
				from: r.sales.id,
				to: r.payments.saleId,
			}),
			paymentEvents: r.many.paymentEvents({
				from: r.sales.id,
				to: r.paymentEvents.saleId,
			}),
		},
		saleItems: {
			sale: r.one.sales({
				from: r.saleItems.saleId,
				to: r.sales.id,
			}),
			variant: r.one.productVariants({
				from: r.saleItems.variantId,
				to: r.productVariants.id,
			}),
		},
		saleStatusHistory: {
			sale: r.one.sales({
				from: r.saleStatusHistory.saleId,
				to: r.sales.id,
			}),
			actor: r.one.user({
				from: r.saleStatusHistory.actorUserId,
				to: r.user.id,
			}),
		},
		payments: {
			sale: r.one.sales({
				from: r.payments.saleId,
				to: r.sales.id,
			}),
			receivedByUser: r.one.user({
				from: r.payments.receivedByUserId,
				to: r.user.id,
			}),
		},
		paymentEvents: {
			sale: r.one.sales({
				from: r.paymentEvents.saleId,
				to: r.sales.id,
			}),
		},
	}),
);
