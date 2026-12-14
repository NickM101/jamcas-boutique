import { type SQLWrapper, sql } from "drizzle-orm";
import { bigint, check, integer, timestamp, uuid } from "drizzle-orm/pg-core";

/**
 * Reusable column/constraint builders for business tables.
 *
 * Rules:
 * - Every invariant stated in the docs must be enforced by the database
 *   (unique, foreign key, check, not null) in the same migration as the table.
 * - Money is stored as integer minor units (P-001). Never use floating point.
 */

/** UUID primary key for business entities. */
export const primaryId = () => uuid("id").primaryKey().defaultRandom();

/** created_at / updated_at pair stored as timestamptz. */
export const timestamps = () => ({
	createdAt: timestamp("created_at", { withTimezone: true })
		.defaultNow()
		.notNull(),
	updatedAt: timestamp("updated_at", { withTimezone: true })
		.defaultNow()
		.$onUpdate(() => new Date())
		.notNull(),
});

/** Count column (stock, quantities). Pair with `nonNegativeCheck`. */
export const quantity = (name: string) => integer(name).notNull().default(0);

/**
 * Money column stored as integer minor units (e.g. KES cents).
 * Pair with `nonNegativeCheck` in the table's constraint list.
 */
export const money = (name: string) =>
	bigint(name, { mode: "number" }).notNull();

/** Optional money column (price overrides, costs). Pair with `nonNegativeCheck`. */
export const moneyNullable = (name: string) => bigint(name, { mode: "number" });

/** Table-level check that a numeric column is never negative. */
export const nonNegativeCheck = (name: string, column: SQLWrapper) =>
	check(name, sql`${column} >= 0`);
