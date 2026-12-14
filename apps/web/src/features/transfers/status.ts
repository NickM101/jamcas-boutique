import type { TransferStatus } from "./types";

export const TRANSFER_STATUSES: TransferStatus[] = [
	"PENDING",
	"DISPATCHED",
	"RECEIVED",
	"CANCELLED",
];

export const TRANSFER_STATUS_LABELS: Record<TransferStatus, string> = {
	PENDING: "Pending",
	DISPATCHED: "Dispatched",
	RECEIVED: "Received",
	CANCELLED: "Cancelled",
};

export const TRANSFER_STATUS_STYLES: Record<TransferStatus, string> = {
	PENDING:
		"border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300",
	DISPATCHED:
		"border-blue-500/40 bg-blue-500/10 text-blue-700 dark:text-blue-300",
	RECEIVED:
		"border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
	CANCELLED: "border-border bg-muted text-muted-foreground",
};
