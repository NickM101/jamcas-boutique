import type { ReservationStatus } from "./types";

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
		"border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
	COMPLETED: "border-border bg-muted text-muted-foreground",
	CANCELLED: "border-border bg-muted text-muted-foreground",
	EXPIRED: "border-border bg-muted text-muted-foreground",
	NO_SHOW: "border-destructive/40 bg-destructive/10 text-destructive",
};

/** Statuses a customer may still cancel (mirrors the API's active statuses). */
const ACTIVE_STATUSES: readonly ReservationStatus[] = [
	"PENDING",
	"CONFIRMED",
	"READY",
];

export function isActiveReservation(status: ReservationStatus): boolean {
	return ACTIVE_STATUSES.includes(status);
}

/** The customer's active reservation holding this variant, if any. */
export function findActiveReservationForVariant<
	T extends {
		status: ReservationStatus;
		items: ReadonlyArray<{ variantId: string }>;
	},
>(reservations: readonly T[] | undefined, variantId: string): T | undefined {
	return reservations?.find(
		(reservation) =>
			isActiveReservation(reservation.status) &&
			reservation.items.some((item) => item.variantId === variantId),
	);
}
