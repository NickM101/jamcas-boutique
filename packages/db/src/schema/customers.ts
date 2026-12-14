import { defineRelationsPart } from "drizzle-orm";
import { pgTable, text } from "drizzle-orm/pg-core";

import { user } from "./auth";
import { primaryId, timestamps } from "./columns";

/**
 * Minimal customer profile (R-005). Every reservation requires a signed-in
 * customer, so the profile is keyed 1:1 to the Better Auth user.
 *
 * Measurement profiles are deferred; they will be added as a separate,
 * access-controlled table.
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
	...timestamps(),
});

export const customerRelations = defineRelationsPart(
	{ customerProfiles, user },
	(r) => ({
		customerProfiles: {
			user: r.one.user({
				from: r.customerProfiles.userId,
				to: r.user.id,
			}),
		},
	}),
);
