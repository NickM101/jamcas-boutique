import type { Session } from "@jamcas-boutique/auth";
import type { Database } from "@jamcas-boutique/db";
import { userRoles } from "@jamcas-boutique/db/schema/branches";
import { TRPCError } from "@trpc/server";
import { eq } from "drizzle-orm";

/**
 * Server-side role and branch authorization (P-007).
 *
 * Branch scope always comes from `user_roles` in the database. Never accept a
 * branch scope from the client as proof of access: procedures pass the branch
 * they are about to touch into `requireRole` and the caller's assignments are
 * checked against it.
 */

export type StaffRole = (typeof userRoles.$inferSelect)["role"];

export type RoleAssignment = {
	role: StaffRole;
	branchId: string | null;
};

export type Caller = {
	userId: string;
	assignments: RoleAssignment[];
};

/** Roles allowed to read or mutate branch stock. */
export const INVENTORY_ROLES = [
	"OWNER",
	"MANAGER",
	"INVENTORY",
] as const satisfies readonly StaffRole[];

function unauthorized(): TRPCError {
	return new TRPCError({
		code: "UNAUTHORIZED",
		message: "Authentication required",
		cause: "No session",
	});
}

function forbidden(message: string): TRPCError {
	return new TRPCError({ code: "FORBIDDEN", message });
}

/** Load the role assignments for the authenticated caller. */
export async function resolveCaller(
	db: Database,
	session: Session | null,
): Promise<Caller> {
	if (!session?.user?.id) {
		throw unauthorized();
	}

	const assignments = await db
		.select({ role: userRoles.role, branchId: userRoles.branchId })
		.from(userRoles)
		.where(eq(userRoles.userId, session.user.id));

	return { userId: session.user.id, assignments };
}

/**
 * OWNER assignments reach every branch. Every other role only reaches the
 * branch recorded on its assignment; a NULL branch grants nothing to them
 * (the database already forbids that combination).
 */
export function canAccessBranch(caller: Caller, branchId: string): boolean {
	return caller.assignments.some(
		(assignment) =>
			assignment.role === "OWNER" || assignment.branchId === branchId,
	);
}

/** True when the caller holds one of `roles` for `branchId`. */
export function hasRoleAtBranch(
	caller: Caller,
	roles: readonly StaffRole[],
	branchId: string,
): boolean {
	return caller.assignments.some(
		(assignment) =>
			roles.includes(assignment.role) &&
			(assignment.role === "OWNER" || assignment.branchId === branchId),
	);
}

/**
 * Branch ids the caller may act on for the given roles.
 * `"all"` only for OWNER; otherwise the assigned branch ids.
 */
export function branchScopeFor(
	caller: Caller,
	roles: readonly StaffRole[],
): "all" | string[] {
	const isOwner = caller.assignments.some(
		(assignment) =>
			assignment.role === "OWNER" && roles.includes(assignment.role),
	);
	if (isOwner) {
		return "all";
	}

	const branchIds = new Set<string>();
	for (const assignment of caller.assignments) {
		if (roles.includes(assignment.role) && assignment.branchId) {
			branchIds.add(assignment.branchId);
		}
	}
	return [...branchIds];
}

/**
 * Require one of `roles`, optionally scoped to a branch.
 *
 * - no session -> UNAUTHORIZED
 * - session without a matching role/branch -> FORBIDDEN
 */
export async function requireRole(
	db: Database,
	session: Session | null,
	roles: readonly StaffRole[],
	branchId?: string,
): Promise<Caller> {
	const caller = await resolveCaller(db, session);

	const allowed =
		branchId === undefined
			? caller.assignments.some((assignment) => roles.includes(assignment.role))
			: hasRoleAtBranch(caller, roles, branchId);

	if (!allowed) {
		throw forbidden(
			branchId
				? "You do not have permission for this branch"
				: "You do not have permission for this action",
		);
	}

	return caller;
}

/** Require one of `roles` at any of the given branches (e.g. a transfer's ends). */
export async function requireRoleAtAnyBranch(
	db: Database,
	session: Session | null,
	roles: readonly StaffRole[],
	branchIds: readonly string[],
): Promise<Caller> {
	const caller = await resolveCaller(db, session);

	if (!branchIds.some((branchId) => hasRoleAtBranch(caller, roles, branchId))) {
		throw forbidden("You do not have permission for this branch");
	}

	return caller;
}
