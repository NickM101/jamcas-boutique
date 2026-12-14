import { defineRelationsPart, sql } from "drizzle-orm";
import {
	check,
	index,
	integer,
	pgEnum,
	pgTable,
	text,
	timestamp,
	uuid,
} from "drizzle-orm/pg-core";

import { user } from "./auth";
import { primaryId, timestamps } from "./columns";
import { customerProfiles } from "./customers";
import { payments, sales } from "./sales";

/** Ledger entry kinds (FR-12). Reversals are compensating rows, never edits. */
export const loyaltyTransactionType = pgEnum("loyalty_transaction_type", [
	"EARN",
	"REDEEM",
	"EXPIRE",
	"ADJUST",
	"REVERSE",
]);

/**
 * Earning and redemption policy with effective dates (L-002). The active rule
 * is the latest row whose window contains the instant; rates can change
 * without a code deployment.
 */
export const loyaltyRules = pgTable(
	"loyalty_rules",
	{
		id: primaryId(),
		/** Points earned per whole KES 100 (10,000 minor units) settled. */
		earnRatePointsPerHundred: integer("earn_rate_points_per_hundred")
			.notNull()
			.default(1),
		/** Redemption value of one point, in minor units. */
		redeemValueMinorPerPoint: integer("redeem_value_minor_per_point")
			.notNull()
			.default(100),
		minRedeemPoints: integer("min_redeem_points").notNull().default(100),
		/** Ceiling on the share of a sale total payable with points. */
		maxRedeemPercent: integer("max_redeem_percent").notNull().default(50),
		effectiveFrom: timestamp("effective_from", {
			withTimezone: true,
		}).notNull(),
		effectiveTo: timestamp("effective_to", { withTimezone: true }),
		createdAt: timestamp("created_at", { withTimezone: true })
			.defaultNow()
			.notNull(),
	},
	(table) => [
		check(
			"loyalty_rules_earn_rate_check",
			sql`${table.earnRatePointsPerHundred} > 0`,
		),
		check(
			"loyalty_rules_redeem_value_check",
			sql`${table.redeemValueMinorPerPoint} > 0`,
		),
		check(
			"loyalty_rules_min_redeem_points_check",
			sql`${table.minRedeemPoints} >= 0`,
		),
		check(
			"loyalty_rules_max_redeem_percent_check",
			sql`${table.maxRedeemPercent} >= 0 AND ${table.maxRedeemPercent} <= 100`,
		),
		check(
			"loyalty_rules_effective_window_check",
			sql`${table.effectiveTo} IS NULL OR ${table.effectiveTo} > ${table.effectiveFrom}`,
		),
		index("loyalty_rules_effective_from_idx").on(table.effectiveFrom),
	],
);

/**
 * One loyalty account per customer profile. `points_balance` is a projection
 * of the append-only ledger, updated in the same transaction (L-003).
 */
export const loyaltyAccounts = pgTable(
	"loyalty_accounts",
	{
		id: primaryId(),
		customerProfileId: uuid("customer_profile_id")
			.notNull()
			.unique()
			.references(() => customerProfiles.id, { onDelete: "restrict" }),
		pointsBalance: integer("points_balance").notNull().default(0),
		/**
		 * Points reserved by pending online checkouts (L-004). Available points
		 * are `points_balance - points_held`; a hold is committed or released
		 * exactly once under the sale row lock.
		 */
		pointsHeld: integer("points_held").notNull().default(0),
		...timestamps(),
	},
	(table) => [
		check(
			"loyalty_accounts_points_balance_check",
			sql`${table.pointsBalance} >= 0`,
		),
		check("loyalty_accounts_points_held_check", sql`${table.pointsHeld} >= 0`),
		check(
			"loyalty_accounts_points_held_lte_balance_check",
			sql`${table.pointsHeld} <= ${table.pointsBalance}`,
		),
	],
);

/**
 * Append-only loyalty ledger (L-003). A trigger rejects UPDATE and DELETE
 * (see the append-only migration); corrections are compensating rows.
 * `idempotency_key` makes awards, redemptions, reversals and adjustments
 * exactly-once.
 */
export const loyaltyTransactions = pgTable(
	"loyalty_transactions",
	{
		id: primaryId(),
		accountId: uuid("account_id")
			.notNull()
			.references(() => loyaltyAccounts.id, { onDelete: "restrict" }),
		saleId: uuid("sale_id").references(() => sales.id, {
			onDelete: "set null",
		}),
		paymentId: uuid("payment_id").references(() => payments.id, {
			onDelete: "set null",
		}),
		type: loyaltyTransactionType("type").notNull(),
		pointsDelta: integer("points_delta").notNull(),
		balanceAfter: integer("balance_after").notNull(),
		reason: text("reason"),
		actorUserId: text("actor_user_id").references(() => user.id, {
			onDelete: "set null",
		}),
		idempotencyKey: text("idempotency_key").notNull().unique(),
		createdAt: timestamp("created_at", { withTimezone: true })
			.defaultNow()
			.notNull(),
	},
	(table) => [
		check(
			"loyalty_transactions_points_delta_check",
			sql`${table.pointsDelta} <> 0`,
		),
		check(
			"loyalty_transactions_balance_after_check",
			sql`${table.balanceAfter} >= 0`,
		),
		index("loyalty_transactions_account_created_idx").on(
			table.accountId,
			table.createdAt,
		),
		index("loyalty_transactions_sale_idx").on(table.saleId),
	],
);

export const loyaltyRelations = defineRelationsPart(
	{
		loyaltyRules,
		loyaltyAccounts,
		loyaltyTransactions,
		customerProfiles,
		sales,
		payments,
		user,
	},
	(r) => ({
		loyaltyAccounts: {
			customerProfile: r.one.customerProfiles({
				from: r.loyaltyAccounts.customerProfileId,
				to: r.customerProfiles.id,
			}),
			transactions: r.many.loyaltyTransactions({
				from: r.loyaltyAccounts.id,
				to: r.loyaltyTransactions.accountId,
			}),
		},
		loyaltyTransactions: {
			account: r.one.loyaltyAccounts({
				from: r.loyaltyTransactions.accountId,
				to: r.loyaltyAccounts.id,
			}),
			sale: r.one.sales({
				from: r.loyaltyTransactions.saleId,
				to: r.sales.id,
			}),
			payment: r.one.payments({
				from: r.loyaltyTransactions.paymentId,
				to: r.payments.id,
			}),
			actor: r.one.user({
				from: r.loyaltyTransactions.actorUserId,
				to: r.user.id,
			}),
		},
	}),
);
