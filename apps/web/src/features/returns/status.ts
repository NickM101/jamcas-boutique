import type { ReturnItemCondition, ReturnStatus, StaffRole } from "./types";

/** Return lifecycle (S-004), in the order the API exposes it. */
export const RETURN_STATUSES: ReturnStatus[] = [
	"REQUESTED",
	"APPROVED",
	"RECEIVED",
	"COMPLETED",
	"REJECTED",
	"CANCELLED",
];

export const RETURN_STATUS_LABELS: Record<ReturnStatus, string> = {
	REQUESTED: "Requested",
	APPROVED: "Approved",
	REJECTED: "Rejected",
	RECEIVED: "Received",
	COMPLETED: "Completed",
	CANCELLED: "Cancelled",
};

export const RETURN_STATUS_STYLES: Record<ReturnStatus, string> = {
	REQUESTED:
		"border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300",
	APPROVED:
		"border-blue-500/40 bg-blue-500/10 text-blue-700 dark:text-blue-300",
	RECEIVED:
		"border-violet-500/40 bg-violet-500/10 text-violet-700 dark:text-violet-300",
	COMPLETED:
		"border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
	REJECTED:
		"border-destructive/40 bg-destructive/10 text-destructive dark:text-red-300",
	CANCELLED: "border-border bg-muted text-muted-foreground",
};

export const RETURN_CONDITION_LABELS: Record<ReturnItemCondition, string> = {
	SELLABLE: "Sellable",
	DAMAGED: "Damaged",
};

export const REFUND_STATUS_LABELS: Record<string, string> = {
	PENDING: "Pending",
	SUCCEEDED: "Succeeded",
	FAILED: "Failed",
};

export const REFUND_METHOD_LABELS: Record<string, string> = {
	CASH: "Cash",
	MPESA: "M-Pesa",
	CARD: "Card",
	LOYALTY: "Loyalty points",
};

/** S-004: returns are accepted within 14 days of a completed sale. */
export const RETURN_WINDOW_DAYS = 14;

const RETURN_WINDOW_MS = RETURN_WINDOW_DAYS * 24 * 60 * 60 * 1000;

type ReturnableSale = {
	status: string;
	completedAt: string | Date | null;
	createdAt: string | Date;
};

function toTime(value: string | Date): number {
	const date = value instanceof Date ? value : new Date(value);
	return date.getTime();
}

/**
 * Whether the return action can be offered. The API enforces the real window
 * and status; this only hides the action when the sale clearly disqualifies.
 */
export function isReturnEligible(
	sale: ReturnableSale,
	now: number = Date.now(),
): boolean {
	if (sale.status !== "COMPLETED") {
		return false;
	}
	const from = sale.completedAt ?? sale.createdAt;
	const time = toTime(from);
	if (Number.isNaN(time)) {
		return true;
	}
	return now - time <= RETURN_WINDOW_MS;
}

/** Customers may cancel only a return that is still requested. */
export function canCustomerCancel(status: ReturnStatus): boolean {
	return status === "REQUESTED";
}

/** Staff may cancel a return that is still being processed. */
export function canStaffCancel(status: ReturnStatus): boolean {
	return (
		status === "REQUESTED" || status === "APPROVED" || status === "RECEIVED"
	);
}

export type StaffAction =
	"approve" | "reject" | "receive" | "complete" | "cancel";

const APPROVE_ROLES: readonly StaffRole[] = ["OWNER", "MANAGER"];
const PROCESS_ROLES: readonly StaffRole[] = ["OWNER", "MANAGER", "SALES"];

/**
 * True when an assignment covers the branch. A null branch means all
 * branches, and OWNER reaches every branch even when recorded against one
 * (mirroring the API's `hasRoleAtBranch`).
 */
export function hasBranchRole(
	assignments: readonly { role: StaffRole; branchId: string | null }[],
	allowed: readonly StaffRole[],
	branchId: string,
): boolean {
	return assignments.some(
		(assignment) =>
			allowed.includes(assignment.role) &&
			(assignment.role === "OWNER" ||
				assignment.branchId === null ||
				assignment.branchId === branchId),
	);
}

/**
 * Actions the signed-in staff member may take from the current status.
 * Mirrors the API's authorization; the API remains authoritative.
 */
export function availableStaffActions(input: {
	status: ReturnStatus;
	branchId: string;
	roles: readonly { role: StaffRole; branchId: string | null }[];
}): StaffAction[] {
	const { status, branchId, roles } = input;
	const canApprove = hasBranchRole(roles, APPROVE_ROLES, branchId);
	const canProcess = hasBranchRole(roles, PROCESS_ROLES, branchId);
	const actions: StaffAction[] = [];

	if (status === "REQUESTED" && canApprove) {
		actions.push("approve", "reject");
	}
	if (status === "APPROVED" && canProcess) {
		actions.push("receive");
	}
	if (status === "RECEIVED" && canProcess) {
		actions.push("complete");
	}
	if (canProcess && canStaffCancel(status)) {
		actions.push("cancel");
	}

	return actions;
}
