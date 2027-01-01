import type { SaleDetail, SaleStatus } from "./types";

export const SALE_STATUS_LABELS: Record<SaleStatus, string> = {
	PENDING_PAYMENT: "Awaiting payment",
	PAID: "Paid",
	COMPLETED: "Completed",
	CANCELLED: "Cancelled",
	EXPIRED: "Expired",
};

export const SALE_STATUS_STYLES: Record<SaleStatus, string> = {
	PENDING_PAYMENT:
		"border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300",
	PAID: "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
	COMPLETED:
		"border-blue-500/40 bg-blue-500/10 text-blue-700 dark:text-blue-300",
	CANCELLED: "border-border bg-muted text-muted-foreground",
	EXPIRED: "border-border bg-muted text-muted-foreground",
};

type PaymentMethod = SaleDetail["payments"][number]["method"];
type PaymentStatus = SaleDetail["payments"][number]["status"];

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
	CASH: "Cash",
	MPESA: "M-Pesa",
	CARD: "Card",
	LOYALTY: "Loyalty points",
};

export const PAYMENT_STATUS_LABELS: Record<PaymentStatus, string> = {
	PENDING: "Pending",
	SUCCEEDED: "Succeeded",
	FAILED: "Failed",
};

/** A sale can still be paid or cancelled only while payment is pending. */
export function isAwaitingPayment(status: SaleStatus): boolean {
	return status === "PENDING_PAYMENT";
}

/** The customer has paid; collection at the branch is the next step. */
export function isFulfilled(status: SaleStatus): boolean {
	return status === "PAID" || status === "COMPLETED";
}

export function isClosed(status: SaleStatus): boolean {
	return status === "CANCELLED" || status === "EXPIRED";
}
