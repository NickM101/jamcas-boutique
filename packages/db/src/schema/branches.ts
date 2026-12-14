import { defineRelationsPart, sql } from "drizzle-orm";
import {
	boolean,
	check,
	index,
	pgEnum,
	pgTable,
	text,
	unique,
	uuid,
} from "drizzle-orm/pg-core";

import { user } from "./auth";
import { primaryId, timestamps } from "./columns";

/** Staff roles (P-007). Authorization is role- plus branch-scoped. */
export const userRole = pgEnum("user_role", [
	"OWNER",
	"MANAGER",
	"SALES",
	"INVENTORY",
]);

export const branches = pgTable("branches", {
	id: primaryId(),
	name: text("name").notNull(),
	address: text("address"),
	phone: text("phone"),
	active: boolean("active").notNull().default(true),
	...timestamps(),
});

/**
 * Role assignment for a Better Auth user.
 *
 * `branch_id = NULL` means all branches (P-007), but only OWNER may hold a
 * global assignment: every other role must be scoped to a branch so a staff
 * member cannot silently gain cross-branch access.
 */
export const userRoles = pgTable(
	"user_roles",
	{
		id: primaryId(),
		userId: text("user_id")
			.notNull()
			.references(() => user.id, { onDelete: "cascade" }),
		role: userRole("role").notNull(),
		branchId: uuid("branch_id").references(() => branches.id, {
			onDelete: "restrict",
		}),
		...timestamps(),
	},
	(table) => [
		unique("user_roles_user_role_branch_key")
			.on(table.userId, table.role, table.branchId)
			.nullsNotDistinct(),
		index("user_roles_branch_idx").on(table.branchId),
		check(
			"user_roles_branch_scope_check",
			sql`${table.role} = 'OWNER' OR ${table.branchId} IS NOT NULL`,
		),
	],
);

export const branchRelations = defineRelationsPart(
	{ branches, userRoles, user },
	(r) => ({
		branches: {
			userRoles: r.many.userRoles({
				from: r.branches.id,
				to: r.userRoles.branchId,
			}),
		},
		userRoles: {
			user: r.one.user({
				from: r.userRoles.userId,
				to: r.user.id,
			}),
			branch: r.one.branches({
				from: r.userRoles.branchId,
				to: r.branches.id,
			}),
		},
	}),
);
