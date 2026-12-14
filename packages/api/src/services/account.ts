import type { Database } from "@jamcas-boutique/db";
import { branches, userRoles } from "@jamcas-boutique/db/schema/branches";
import { customerProfiles } from "@jamcas-boutique/db/schema/customers";
import { asc, eq } from "drizzle-orm";

/**
 * Account overview for the signed-in user's dashboard.
 *
 * Roles come from `user_roles` (P-007) with branch names resolved for display;
 * a NULL branch means all branches. The customer profile is optional: it only
 * exists after the user's first reservation or profile update.
 */
export async function getAccountOverview(db: Database, userId: string) {
	const roles = await db
		.select({
			role: userRoles.role,
			branchId: userRoles.branchId,
			branchName: branches.name,
		})
		.from(userRoles)
		.leftJoin(branches, eq(branches.id, userRoles.branchId))
		.where(eq(userRoles.userId, userId))
		.orderBy(asc(userRoles.role));

	const [customerProfile] = await db
		.select({
			id: customerProfiles.id,
			fullName: customerProfiles.fullName,
			phone: customerProfiles.phone,
		})
		.from(customerProfiles)
		.where(eq(customerProfiles.userId, userId));

	return { roles, customerProfile: customerProfile ?? null };
}
