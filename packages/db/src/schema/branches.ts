import { defineRelationsPart, sql } from "drizzle-orm";
import {
	boolean,
	check,
	index,
	integer,
	pgEnum,
	pgTable,
	text,
	time,
	unique,
	uuid,
} from "drizzle-orm/pg-core";

import { user } from "./auth";
import { money, primaryId, timestamps } from "./columns";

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
 * Per-branch operating configuration (R-001, R-003).
 *
 * `closed_weekdays` uses PostgreSQL `date_part('dow')` values (0 = Sunday).
 * Opening hours are local wall-clock times interpreted in `timezone`.
 */
export const branchSettings = pgTable(
	"branch_settings",
	{
		id: primaryId(),
		branchId: uuid("branch_id")
			.notNull()
			.references(() => branches.id, { onDelete: "cascade" }),
		timezone: text("timezone").notNull().default("Africa/Nairobi"),
		openingTime: time("opening_time").notNull().default("09:00"),
		closingTime: time("closing_time").notNull().default("18:00"),
		closedWeekdays: integer("closed_weekdays")
			.array()
			.notNull()
			.default(sql`'{0}'`),
		appointmentSlotMinutes: integer("appointment_slot_minutes")
			.notNull()
			.default(45),
		fittingCapacity: integer("fitting_capacity").notNull().default(2),
		holdGraceMinutes: integer("hold_grace_minutes").notNull().default(30),
		pendingExpiryHours: integer("pending_expiry_hours").notNull().default(24),
		requiresReservationConfirmation: boolean(
			"requires_reservation_confirmation",
		)
			.notNull()
			.default(false),
		/** Discount ceiling for SALES staff (S-007); OWNER/MANAGER may exceed. */
		maxDiscountPercent: integer("max_discount_percent").notNull().default(10),
		/** How long an online checkout holds stock before expiring (S-005). */
		onlineSaleHoldMinutes: integer("online_sale_hold_minutes")
			.notNull()
			.default(30),
		/** Paid priority fitting fee in minor units (PR-001, default KES 200). */
		priorityFeeMinor: money("priority_fee_minor").default(20_000),
		...timestamps(),
	},
	(table) => [
		unique("branch_settings_branch_id_key").on(table.branchId),
		check(
			"branch_settings_appointment_slot_minutes_check",
			sql`${table.appointmentSlotMinutes} > 0`,
		),
		check(
			"branch_settings_fitting_capacity_check",
			sql`${table.fittingCapacity} > 0`,
		),
		check(
			"branch_settings_opening_before_closing_check",
			sql`${table.openingTime} < ${table.closingTime}`,
		),
		check(
			"branch_settings_hold_grace_minutes_check",
			sql`${table.holdGraceMinutes} >= 0`,
		),
		check(
			"branch_settings_pending_expiry_hours_check",
			sql`${table.pendingExpiryHours} > 0`,
		),
		check(
			"branch_settings_closed_weekdays_check",
			sql`${table.closedWeekdays} <@ '{0,1,2,3,4,5,6}'::integer[]`,
		),
		check(
			"branch_settings_max_discount_percent_check",
			sql`${table.maxDiscountPercent} >= 0 AND ${table.maxDiscountPercent} <= 100`,
		),
		check(
			"branch_settings_online_sale_hold_minutes_check",
			sql`${table.onlineSaleHoldMinutes} > 0`,
		),
		check(
			"branch_settings_priority_fee_minor_check",
			sql`${table.priorityFeeMinor} >= 0`,
		),
	],
);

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
	{ branches, branchSettings, userRoles, user },
	(r) => ({
		branches: {
			settings: r.one.branchSettings({
				from: r.branches.id,
				to: r.branchSettings.branchId,
			}),
			userRoles: r.many.userRoles({
				from: r.branches.id,
				to: r.userRoles.branchId,
			}),
		},
		branchSettings: {
			branch: r.one.branches({
				from: r.branchSettings.branchId,
				to: r.branches.id,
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
