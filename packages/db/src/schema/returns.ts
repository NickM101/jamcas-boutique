import { defineRelationsPart, sql } from "drizzle-orm";
import {
	boolean,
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

import { user } from "./auth";
import { branches } from "./branches";
import { productVariants } from "./catalogue";
import { money, primaryId, timestamps } from "./columns";
import { customerProfiles } from "./customers";
import { paymentMethod, payments, saleItems, sales } from "./sales";

/** Return lifecycle (S-004). */
export const returnStatus = pgEnum("return_status", [
	"REQUESTED",
	"APPROVED",
	"REJECTED",
	"RECEIVED",
	"COMPLETED",
	"CANCELLED",
]);

/** Whether a returned garment can go back on the shelf. */
export const returnItemCondition = pgEnum("return_item_condition", [
	"SELLABLE",
	"DAMAGED",
]);

export const refundStatus = pgEnum("refund_status", [
	"PENDING",
	"SUCCEEDED",
	"FAILED",
]);

/**
 * A customer return or exchange request against a completed sale (S-004).
 *
 * The sale and branch are fixed at request time; `customer_profile_id` is the
 * sale's customer when there is one. Status moves REQUESTED -> APPROVED ->
 * RECEIVED -> COMPLETED, or to REJECTED/CANCELLED, and every transition is
 * recorded in `return_status_history`.
 */
export const returns = pgTable(
	"returns",
	{
		id: primaryId(),
		reference: text("reference").notNull().unique(),
		saleId: uuid("sale_id")
			.notNull()
			.references(() => sales.id, { onDelete: "restrict" }),
		branchId: uuid("branch_id")
			.notNull()
			.references(() => branches.id, { onDelete: "restrict" }),
		customerProfileId: uuid("customer_profile_id").references(
			() => customerProfiles.id,
			{ onDelete: "restrict" },
		),
		status: returnStatus("status").notNull().default("REQUESTED"),
		reason: text("reason").notNull(),
		requestedByUserId: text("requested_by_user_id").references(() => user.id, {
			onDelete: "set null",
		}),
		processedByUserId: text("processed_by_user_id").references(() => user.id, {
			onDelete: "set null",
		}),
		approvedAt: timestamp("approved_at", { withTimezone: true }),
		rejectedAt: timestamp("rejected_at", { withTimezone: true }),
		receivedAt: timestamp("received_at", { withTimezone: true }),
		completedAt: timestamp("completed_at", { withTimezone: true }),
		cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
		notes: text("notes"),
		...timestamps(),
	},
	(table) => [
		index("returns_sale_idx").on(table.saleId),
		index("returns_branch_status_idx").on(table.branchId, table.status),
		index("returns_customer_profile_idx").on(table.customerProfileId),
	],
);

/**
 * Returned lines. `unit_refund_minor` and `refund_minor` snapshot the refund
 * at request time so later price changes cannot rewrite history; the database
 * enforces the multiplication invariant.
 */
export const returnItems = pgTable(
	"return_items",
	{
		id: primaryId(),
		returnId: uuid("return_id")
			.notNull()
			.references(() => returns.id, { onDelete: "cascade" }),
		saleItemId: uuid("sale_item_id")
			.notNull()
			.references(() => saleItems.id, { onDelete: "restrict" }),
		variantId: uuid("variant_id")
			.notNull()
			.references(() => productVariants.id, { onDelete: "restrict" }),
		quantity: integer("quantity").notNull(),
		condition: returnItemCondition("condition").notNull(),
		restock: boolean("restock").notNull().default(true),
		unitRefundMinor: money("unit_refund_minor"),
		refundMinor: money("refund_minor"),
	},
	(table) => [
		unique("return_items_return_sale_item_key").on(
			table.returnId,
			table.saleItemId,
		),
		check("return_items_quantity_positive_check", sql`${table.quantity} > 0`),
		check(
			"return_items_unit_refund_minor_check",
			sql`${table.unitRefundMinor} >= 0`,
		),
		check("return_items_refund_minor_check", sql`${table.refundMinor} >= 0`),
		check(
			"return_items_refund_total_check",
			sql`${table.refundMinor} = ${table.unitRefundMinor} * ${table.quantity}`,
		),
		index("return_items_variant_idx").on(table.variantId),
	],
);

/**
 * Money refunded to the original tender (S-004). Payments are never edited:
 * a refund is a new row linked to the return and, when known, the payment it
 * compensates. `idempotency_key` makes a retried completion exactly-once;
 * `(provider, provider_reference)` prevents refunding the same provider
 * transaction twice (NULL references are unconstrained by Postgres).
 */
export const refunds = pgTable(
	"refunds",
	{
		id: primaryId(),
		returnId: uuid("return_id")
			.notNull()
			.references(() => returns.id, { onDelete: "restrict" }),
		saleId: uuid("sale_id")
			.notNull()
			.references(() => sales.id, { onDelete: "restrict" }),
		paymentId: uuid("payment_id").references(() => payments.id, {
			onDelete: "set null",
		}),
		method: paymentMethod("method").notNull(),
		amountMinor: money("amount_minor"),
		status: refundStatus("status").notNull().default("PENDING"),
		provider: text("provider"),
		providerReference: text("provider_reference"),
		idempotencyKey: text("idempotency_key").notNull().unique(),
		processedByUserId: text("processed_by_user_id").references(() => user.id, {
			onDelete: "set null",
		}),
		paidAt: timestamp("paid_at", { withTimezone: true }),
		createdAt: timestamp("created_at", { withTimezone: true })
			.defaultNow()
			.notNull(),
	},
	(table) => [
		unique("refunds_provider_reference_key").on(
			table.provider,
			table.providerReference,
		),
		check("refunds_amount_minor_positive_check", sql`${table.amountMinor} > 0`),
		index("refunds_return_idx").on(table.returnId),
		index("refunds_sale_idx").on(table.saleId),
	],
);

/**
 * Append-only return audit trail. Corrections are new rows; a trigger rejects
 * UPDATE and DELETE (see the append-only migration).
 */
export const returnStatusHistory = pgTable(
	"return_status_history",
	{
		id: primaryId(),
		returnId: uuid("return_id")
			.notNull()
			.references(() => returns.id, { onDelete: "cascade" }),
		fromStatus: returnStatus("from_status"),
		toStatus: returnStatus("to_status").notNull(),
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
			"return_status_history_transition_check",
			sql`${table.fromStatus} IS DISTINCT FROM ${table.toStatus}`,
		),
		index("return_status_history_return_created_idx").on(
			table.returnId,
			table.createdAt,
		),
	],
);

export const returnsRelations = defineRelationsPart(
	{
		returns,
		returnItems,
		refunds,
		returnStatusHistory,
		sales,
		saleItems,
		payments,
		branches,
		customerProfiles,
		productVariants,
		user,
	},
	(r) => ({
		returns: {
			sale: r.one.sales({
				from: r.returns.saleId,
				to: r.sales.id,
			}),
			branch: r.one.branches({
				from: r.returns.branchId,
				to: r.branches.id,
			}),
			customerProfile: r.one.customerProfiles({
				from: r.returns.customerProfileId,
				to: r.customerProfiles.id,
			}),
			requestedByUser: r.one.user({
				from: r.returns.requestedByUserId,
				to: r.user.id,
			}),
			processedByUser: r.one.user({
				from: r.returns.processedByUserId,
				to: r.user.id,
			}),
			items: r.many.returnItems({
				from: r.returns.id,
				to: r.returnItems.returnId,
			}),
			refunds: r.many.refunds({
				from: r.returns.id,
				to: r.refunds.returnId,
			}),
			statusHistory: r.many.returnStatusHistory({
				from: r.returns.id,
				to: r.returnStatusHistory.returnId,
			}),
		},
		returnItems: {
			return: r.one.returns({
				from: r.returnItems.returnId,
				to: r.returns.id,
			}),
			saleItem: r.one.saleItems({
				from: r.returnItems.saleItemId,
				to: r.saleItems.id,
			}),
			variant: r.one.productVariants({
				from: r.returnItems.variantId,
				to: r.productVariants.id,
			}),
		},
		refunds: {
			return: r.one.returns({
				from: r.refunds.returnId,
				to: r.returns.id,
			}),
			sale: r.one.sales({
				from: r.refunds.saleId,
				to: r.sales.id,
			}),
			payment: r.one.payments({
				from: r.refunds.paymentId,
				to: r.payments.id,
			}),
			processedByUser: r.one.user({
				from: r.refunds.processedByUserId,
				to: r.user.id,
			}),
		},
		returnStatusHistory: {
			return: r.one.returns({
				from: r.returnStatusHistory.returnId,
				to: r.returns.id,
			}),
			actor: r.one.user({
				from: r.returnStatusHistory.actorUserId,
				to: r.user.id,
			}),
		},
	}),
);
