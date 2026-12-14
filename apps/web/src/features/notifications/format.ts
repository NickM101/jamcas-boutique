/**
 * Formatting helpers for the notification inbox.
 *
 * Dates arrive as `Date` objects from the server types but as ISO strings over
 * the wire, so every helper accepts both. The unread badge is capped so a busy
 * inbox never widens the header.
 */

import type { NotificationType } from "./types";

export const NOTIFICATION_TIME_ZONE = "Africa/Nairobi";

/** Longest badge shown in the header bell; anything above reads "9+". */
export const UNREAD_BADGE_CAP = 9;

const NOTIFICATION_TYPE_LABELS = {
	RESERVATION_CONFIRMED: "Reservation confirmed",
	RESERVATION_READY: "Reservation ready",
	RESERVATION_CANCELLED: "Reservation cancelled",
	RESERVATION_COMPLETED: "Reservation completed",
	RESERVATION_EXPIRED: "Reservation expired",
	RESERVATION_NO_SHOW: "Reservation missed",
	SALE_PAID: "Online sale paid",
	SALE_COMPLETED: "Sale completed",
	PAYMENT_RECEIVED: "Payment received",
	APPOINTMENT_REMINDER: "Appointment reminder",
	STAFF_NEW_RESERVATION: "New reservation",
	STAFF_NEW_ONLINE_SALE: "New online sale",
} satisfies Record<NotificationType, string>;

/** Human label for a notification kind; unknown kinds stay generic. */
export function notificationTypeLabel(type: string): string {
	return (
		(NOTIFICATION_TYPE_LABELS as Record<string, string | undefined>)[type] ??
		"Notification"
	);
}

type DateValue = string | Date;

function toDate(value: DateValue | null | undefined): Date | null {
	if (!value) {
		return null;
	}
	const date = value instanceof Date ? value : new Date(value);
	return Number.isNaN(date.getTime()) ? null : date;
}

/** Medium date + short time in the boutique timezone, e.g. "14 Dec 2026, 09:00". */
export function formatNotificationDateTime(
	value: DateValue | null | undefined,
): string {
	const date = toDate(value);
	if (!date) {
		return "—";
	}

	return new Intl.DateTimeFormat("en-KE", {
		dateStyle: "medium",
		timeStyle: "short",
		timeZone: NOTIFICATION_TIME_ZONE,
	}).format(date);
}

/**
 * Compact age for the list: "Just now", "5 min ago", "3 h ago", "2 d ago",
 * then the absolute date once a notification is a week old.
 */
export function formatRelativeTime(
	value: DateValue | null | undefined,
	now: Date = new Date(),
): string {
	const date = toDate(value);
	if (!date) {
		return "—";
	}

	const diff = now.getTime() - date.getTime();
	if (diff < 60_000) {
		return "Just now";
	}
	const minutes = Math.floor(diff / 60_000);
	if (minutes < 60) {
		return `${minutes} min ago`;
	}
	const hours = Math.floor(minutes / 60);
	if (hours < 24) {
		return `${hours} h ago`;
	}
	const days = Math.floor(hours / 24);
	if (days < 7) {
		return `${days} d ago`;
	}
	return formatNotificationDateTime(date);
}

/** Badge text for an unread count, capped; zero renders nothing. */
export function formatUnreadBadge(count: number): string {
	if (count <= 0) {
		return "";
	}
	return count > UNREAD_BADGE_CAP ? `${UNREAD_BADGE_CAP}+` : String(count);
}
