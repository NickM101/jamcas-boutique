import type { AppRouter } from "@jamcas-boutique/api/routers/index";
import type { inferRouterOutputs } from "@trpc/server";

/**
 * Returns view types are derived from the API router so the web app never
 * invents statuses, refunds or money of its own.
 */
type RouterOutputs = inferRouterOutputs<AppRouter>;

export type ReturnSummary = RouterOutputs["returns"]["mine"][number];
export type ReturnDetail = RouterOutputs["returns"]["get"];
export type ReturnStatus = ReturnSummary["status"];
export type ReturnItemCondition = ReturnDetail["items"][number]["condition"];
export type ReturnItem = ReturnDetail["items"][number];
export type ReturnRefund = ReturnDetail["refunds"][number];
export type ReturnHistoryEntry = ReturnDetail["history"][number];
export type SaleForReturn = RouterOutputs["sales"]["mine"][number];
export type SaleItemForReturn = SaleForReturn["items"][number];
export type BranchOption = RouterOutputs["catalogue"]["listBranches"][number];

export type StaffRole = "OWNER" | "MANAGER" | "SALES" | "INVENTORY";

/** One role assignment from `account.me`; a null branch means all branches. */
export type RoleAssignment = {
	role: StaffRole;
	branchId: string | null;
	branchName: string | null;
};

/** Draft state for one sale line inside the request dialog. */
export type ReturnLineDraft = {
	selected: boolean;
	quantity: string;
	condition: ReturnItemCondition;
	restock: boolean;
};
