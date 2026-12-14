import { type SQLWrapper, sql } from "drizzle-orm";
import { check, integer, timestamp, uuid } from "drizzle-orm/pg-core";

/**
 * Reusable column/constraint builders for business tables.
 *
 * Rules:
 * - Every invariant stated in the docs must be enforced by the database
 *   (unique, foreign key, check, not null) in the same migration as the table.
 * - Money is not defined here yet: representation (numeric(12,2) vs integer
 *   minor units) is an open decision. Never use floating point.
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

/** Table-level check that a numeric column is never negative. */
export const nonNegativeCheck = (name: string, column: SQLWrapper) =>
	check(name, sql`${column} >= 0`);
