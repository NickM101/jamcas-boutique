import type { PaymentMethod, PosPaymentMethod, SaleStatus } from "./types";

export const SALE_STATUSES: SaleStatus[] = [
	"PENDING_PAYMENT",
	"PAID",
	"COMPLETED",
	"CANCELLED",
	"EXPIRED",
];

export const SALE_STATUS_LABELS: Record<SaleStatus, string> = {
	PENDING_PAYMENT: "Payment pending",
	PAID: "Paid",
	COMPLETED: "Completed",
	CANCELLED: "Cancelled",
	EXPIRED: "Expired",
};

export const SALE_STATUS_STYLES: Record<SaleStatus, string> = {
	PENDING_PAYMENT:
		"border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300",
	PAID: "border-blue-500/40 bg-blue-500/10 text-blue-700 dark:text-blue-300",
	COMPLETED:
		"border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
	CANCELLED: "border-border bg-muted text-muted-foreground",
	EXPIRED: "border-border bg-muted text-muted-foreground",
};

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
	CASH: "Cash",
	MPESA: "M-Pesa",
	CARD: "Card",
	LOYALTY: "Loyalty points",
};

/** POS counter methods (S-003): cash and M-Pesa are recorded by staff. */
export const POS_PAYMENT_METHODS: PosPaymentMethod[] = ["CASH", "MPESA"];

/** A sale that can still accept a payment or be cancelled. */
export function isSaleOpen(status: SaleStatus): boolean {
	return status === "PENDING_PAYMENT";
}

export function isSaleSettled(status: SaleStatus): boolean {
	return status === "PAID" || status === "COMPLETED";
}
