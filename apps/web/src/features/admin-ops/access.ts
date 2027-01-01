import type { RoleAssignmentView, StaffRole } from "./types";

/**
 * Administration landing-page sections and the roles that may use them.
 * Mirrors the authorization in `packages/api/src/routers/admin.ts`: the API is
 * authoritative, this map only decides what the navigation shows.
 */
export type AdminSection = {
	href: string;
	title: string;
	description: string;
	roles: readonly StaffRole[];
};

export const ADMIN_SECTIONS: readonly AdminSection[] = [
	{
		href: "/staff/admin/catalogue",
		title: "Catalogue",
		description:
			"Products, variants, categories, occasions and product images.",
		roles: ["OWNER", "MANAGER", "INVENTORY"],
	},
	{
		href: "/staff/admin/taxonomy",
		title: "Taxonomy",
		description: "Categories and occasions used to organise the catalogue.",
		roles: ["OWNER", "MANAGER", "INVENTORY"],
	},
	{
		href: "/staff/admin/branches",
		title: "Branches",
		description:
			"Branch details, trading hours, fitting capacity, hold and expiry settings.",
		roles: ["OWNER", "MANAGER"],
	},
	{
		href: "/staff/admin/loyalty",
		title: "Loyalty",
		description: "Effective-dated earn and redemption rules.",
		roles: ["OWNER"],
	},
	{
		href: "/staff/admin/users",
		title: "Users",
		description: "Staff accounts, role assignments and branch access.",
		roles: ["OWNER"],
	},
	{
		href: "/staff/admin/customers",
		title: "Customers",
		description:
			"Read-only customer directory with contact details and activity counts.",
		roles: ["OWNER", "MANAGER"],
	},
	{
		href: "/staff/admin/stock-notifications",
		title: "Stock requests",
		description:
			"Customers waiting for an out-of-stock size, with their WhatsApp number.",
		roles: ["OWNER", "MANAGER"],
	},
	{
		href: "/staff/admin/reports",
		title: "Reports",
		description:
			"Sales totals, top products, outstanding balances and reservations.",
		roles: ["OWNER", "MANAGER"],
	},
	{
		href: "/staff/admin/audit",
		title: "Audit log",
		description: "Append-only record of administrative changes.",
		roles: ["OWNER"],
	},
];

export function hasRole(
	assignments: readonly Pick<RoleAssignmentView, "role">[],
	role: StaffRole,
): boolean {
	return assignments.some((assignment) => assignment.role === role);
}

export function visibleAdminSections(
	assignments: readonly Pick<RoleAssignmentView, "role">[],
): AdminSection[] {
	return ADMIN_SECTIONS.filter((section) =>
		section.roles.some((role) => hasRole(assignments, role)),
	);
}

/** Human label for a role assignment, including its branch scope. */
export function roleAssignmentLabel(
	assignment: Pick<RoleAssignmentView, "role" | "branchName">,
): string {
	return assignment.branchName
		? `${assignment.role} · ${assignment.branchName}`
		: `${assignment.role} · All branches`;
}
