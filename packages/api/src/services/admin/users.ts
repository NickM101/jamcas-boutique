import type { Database } from "@jamcas-boutique/db";
import { user } from "@jamcas-boutique/db/schema/auth";
import { branches, userRoles } from "@jamcas-boutique/db/schema/branches";
import { and, count, eq, ilike, inArray, or, type SQL } from "drizzle-orm";

import type { StaffRole } from "../../authz";
import { ServiceError } from "../errors";
import { recordAudit } from "./audit";
import { auditValue, isUniqueViolation, likePattern } from "./shared";

export type ListUsersInput = {
	search?: string;
	limit: number;
	offset: number;
};

/**
 * Better Auth users with their role assignments and branch names. Credentials
 * (account rows, sessions, hashes) are never selected.
 */
export async function listUsers(db: Database, input: ListUsersInput) {
	const conditions: SQL[] = [];
	if (input.search) {
		const pattern = likePattern(input.search);
		conditions.push(
			or(ilike(user.name, pattern), ilike(user.email, pattern)) as SQL,
		);
	}
	const where = conditions.length ? and(...conditions) : undefined;

	const [users, total] = await Promise.all([
		db
			.select({
				id: user.id,
				name: user.name,
				email: user.email,
				createdAt: user.createdAt,
			})
			.from(user)
			.where(where)
			.orderBy(user.name)
			.limit(input.limit)
			.offset(input.offset),
		db.select({ value: count() }).from(user).where(where),
	]);

	const userIds = users.map((row) => row.id);
	const roleRows =
		userIds.length === 0
			? []
			: await db
					.select({
						id: userRoles.id,
						userId: userRoles.userId,
						role: userRoles.role,
						branchId: userRoles.branchId,
						branchName: branches.name,
					})
					.from(userRoles)
					.leftJoin(branches, eq(branches.id, userRoles.branchId))
					.where(inArray(userRoles.userId, userIds))
					.orderBy(userRoles.role);

	const rolesByUser = Map.groupBy(roleRows, (row) => row.userId);

	return {
		items: users.map((row) => ({
			...row,
			roles: rolesByUser.get(row.id) ?? [],
		})),
		total: total[0]?.value ?? 0,
	};
}

export type AssignRoleInput = {
	userId: string;
	role: StaffRole;
	branchId?: string | null;
	actorUserId: string;
};

/** OWNER-only role assignment (A-006). */
export async function assignRole(db: Database, input: AssignRoleInput) {
	try {
		return await db.transaction(async (tx) => {
			const [target] = await tx
				.select({ id: user.id })
				.from(user)
				.where(eq(user.id, input.userId));
			if (!target) {
				throw new ServiceError("NOT_FOUND", "User not found");
			}

			const branchId = input.branchId ?? null;
			if (input.role !== "OWNER" && branchId === null) {
				throw new ServiceError(
					"BAD_REQUEST",
					"Only an OWNER role may be assigned without a branch",
				);
			}
			if (branchId) {
				const [branch] = await tx
					.select({ id: branches.id })
					.from(branches)
					.where(eq(branches.id, branchId));
				if (!branch) {
					throw new ServiceError("NOT_FOUND", "Branch not found");
				}
			}

			const [assignment] = await tx
				.insert(userRoles)
				.values({ userId: input.userId, role: input.role, branchId })
				.returning();
			if (!assignment) {
				throw new ServiceError("CONFLICT", "Role could not be assigned");
			}

			await recordAudit(tx, {
				actorUserId: input.actorUserId,
				action: "userRole.assign",
				entityType: "user_role",
				entityId: assignment.id,
				after: auditValue(assignment),
			});

			return assignment;
		});
	} catch (error) {
		if (isUniqueViolation(error)) {
			throw new ServiceError("CONFLICT", "This role is already assigned");
		}
		throw error;
	}
}

/** Remove a role assignment, refusing to remove the last OWNER (A-006). */
export async function removeRole(
	db: Database,
	input: { userRoleId: string; actorUserId: string },
) {
	return await db.transaction(async (tx) => {
		const [assignment] = await tx
			.select()
			.from(userRoles)
			.where(eq(userRoles.id, input.userRoleId))
			.for("update");
		if (!assignment) {
			throw new ServiceError("NOT_FOUND", "Role assignment not found");
		}

		if (assignment.role === "OWNER") {
			const [owners] = await tx
				.select({ value: count() })
				.from(userRoles)
				.where(eq(userRoles.role, "OWNER"));
			if ((owners?.value ?? 0) <= 1) {
				throw new ServiceError(
					"CONFLICT",
					"Cannot remove the last OWNER assignment",
				);
			}
		}

		await tx.delete(userRoles).where(eq(userRoles.id, assignment.id));

		await recordAudit(tx, {
			actorUserId: input.actorUserId,
			action: "userRole.remove",
			entityType: "user_role",
			entityId: assignment.id,
			before: auditValue(assignment),
		});

		return { removedId: assignment.id };
	});
}
