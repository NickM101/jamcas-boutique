/**
 * Customer-facing view of a notification row (N-002, N-004).
 *
 * The API returns the database enum for `type`, and dates as `Date` on the
 * server but ISO strings over the JSON wire, so view helpers accept both.
 */
export type NotificationType =
	| "RESERVATION_CONFIRMED"
	| "RESERVATION_READY"
	| "RESERVATION_CANCELLED"
	| "RESERVATION_COMPLETED"
	| "RESERVATION_EXPIRED"
	| "RESERVATION_NO_SHOW"
	| "SALE_PAID"
	| "SALE_COMPLETED"
	| "PAYMENT_RECEIVED"
	| "APPOINTMENT_REMINDER"
	| "STAFF_NEW_RESERVATION"
	| "STAFF_NEW_ONLINE_SALE";

export type NotificationView = {
	id: string;
	type: NotificationType;
	title: string;
	body: string;
	readAt: string | Date | null;
	createdAt: string | Date;
};
