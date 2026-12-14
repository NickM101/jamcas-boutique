import type { ReservationItemStatus, ReservationStatus } from "./types";

export const RESERVATION_STATUSES: ReservationStatus[] = [
	"PENDING",
	"CONFIRMED",
	"READY",
	"COMPLETED",
	"CANCELLED",
	"EXPIRED",
	"NO_SHOW",
];

export const RESERVATION_STATUS_LABELS: Record<ReservationStatus, string> = {
	PENDING: "Pending",
	CONFIRMED: "Confirmed",
	READY: "Ready",
	COMPLETED: "Completed",
	CANCELLED: "Cancelled",
	EXPIRED: "Expired",
	NO_SHOW: "No-show",
};

export const RESERVATION_STATUS_STYLES: Record<ReservationStatus, string> = {
	PENDING:
		"border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300",
	CONFIRMED:
		"border-blue-500/40 bg-blue-500/10 text-blue-700 dark:text-blue-300",
	READY:
		"border-violet-500/40 bg-violet-500/10 text-violet-700 dark:text-violet-300",
	COMPLETED:
		"border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
	CANCELLED: "border-border bg-muted text-muted-foreground",
	EXPIRED: "border-border bg-muted text-muted-foreground",
	NO_SHOW:
		"border-destructive/40 bg-destructive/10 text-destructive dark:text-red-300",
};

export const ITEM_STATUS_LABELS: Record<ReservationItemStatus, string> = {
	ALLOCATED: "Held",
	RELEASED: "Released",
	CONSUMED: "Consumed",
};
