import { defineRelationsPart, type SQLWrapper, sql } from "drizzle-orm";
import {
	boolean,
	check,
	foreignKey,
	index,
	numeric,
	pgEnum,
	pgTable,
	text,
	timestamp,
	uuid,
} from "drizzle-orm/pg-core";

import { user } from "./auth";
import { primaryId, timestamps } from "./columns";

/** Display preference for measurements; values are always stored in cm (M-001). */
export const measurementUnit = pgEnum("measurement_unit", ["CM", "IN"]);

/** Optional body measurement, stored as decimal centimetres. */
const measurementCm = (name: string) =>
	numeric(name, { precision: 5, scale: 1, mode: "number" });

/** A supplied measurement must be inside the plausible 20-300 cm range. */
const measurementRangeCheck = (name: string, column: SQLWrapper) =>
	check(
		`${name}_check`,
		sql`${column} IS NULL OR (${column} >= 20 AND ${column} <= 300)`,
	);

/**
 * Minimal customer profile (R-005). Every reservation requires a signed-in
 * customer, so the profile is keyed 1:1 to the Better Auth user.
 *
 * `engagementOptOut` is the customer's consent switch for engagement events
 * (E-001, E-003): when true, no new events are recorded and existing ones are
 * deleted.
 */
export const customerProfiles = pgTable("customer_profiles", {
	id: primaryId(),
	userId: text("user_id")
		.notNull()
		.unique()
		.references(() => user.id, { onDelete: "cascade" }),
	fullName: text("full_name"),
	phone: text("phone"),
	notes: text("notes"),
	engagementOptOut: boolean("engagement_opt_out").notNull().default(false),
	...timestamps(),
});

/**
 * Dated measurement snapshots (M-001, M-002). The newest `recordedAt` is the
 * current profile and older rows are history. Access is restricted to the
 * owning customer and OWNER/MANAGER staff; rows cascade with the profile.
 */
export const customerMeasurementProfiles = pgTable(
	"customer_measurement_profiles",
	{
		id: primaryId(),
		customerProfileId: uuid("customer_profile_id").notNull(),
		/** Display preference only; every stored value is centimetres. */
		unit: measurementUnit("unit").notNull().default("CM"),
		bustCm: measurementCm("bust_cm"),
		waistCm: measurementCm("waist_cm"),
		hipsCm: measurementCm("hips_cm"),
		heightCm: measurementCm("height_cm"),
		inseamCm: measurementCm("inseam_cm"),
		shoulderCm: measurementCm("shoulder_cm"),
		sleeveCm: measurementCm("sleeve_cm"),
		notes: text("notes"),
		recordedAt: timestamp("recorded_at", { withTimezone: true })
			.defaultNow()
			.notNull(),
		createdAt: timestamp("created_at", { withTimezone: true })
			.defaultNow()
			.notNull(),
	},
	(table) => [
		foreignKey({
			columns: [table.customerProfileId],
			foreignColumns: [customerProfiles.id],
			name: "customer_measurement_profiles_profile_id_fkey",
		}).onDelete("cascade"),
		index("customer_measurement_profiles_customer_recorded_idx").on(
			table.customerProfileId,
			table.recordedAt.desc(),
		),
		measurementRangeCheck(
			"customer_measurement_profiles_bust_cm",
			table.bustCm,
		),
		measurementRangeCheck(
			"customer_measurement_profiles_waist_cm",
			table.waistCm,
		),
		measurementRangeCheck(
			"customer_measurement_profiles_hips_cm",
			table.hipsCm,
		),
		measurementRangeCheck(
			"customer_measurement_profiles_height_cm",
			table.heightCm,
		),
		measurementRangeCheck(
			"customer_measurement_profiles_inseam_cm",
			table.inseamCm,
		),
		measurementRangeCheck(
			"customer_measurement_profiles_shoulder_cm",
			table.shoulderCm,
		),
		measurementRangeCheck(
			"customer_measurement_profiles_sleeve_cm",
			table.sleeveCm,
		),
		check(
			"customer_measurement_profiles_at_least_one_check",
			sql`num_nonnulls(
				${table.bustCm},
				${table.waistCm},
				${table.hipsCm},
				${table.heightCm},
				${table.inseamCm},
				${table.shoulderCm},
				${table.sleeveCm}
			) > 0`,
		),
	],
);

export const customerRelations = defineRelationsPart(
	{
		customerProfiles,
		customerMeasurementProfiles,
		user,
	},
	(r) => ({
		customerProfiles: {
			user: r.one.user({
				from: r.customerProfiles.userId,
				to: r.user.id,
			}),
			measurements: r.many.customerMeasurementProfiles({
				from: r.customerProfiles.id,
				to: r.customerMeasurementProfiles.customerProfileId,
			}),
		},
		customerMeasurementProfiles: {
			customerProfile: r.one.customerProfiles({
				from: r.customerMeasurementProfiles.customerProfileId,
				to: r.customerProfiles.id,
			}),
		},
	}),
);
