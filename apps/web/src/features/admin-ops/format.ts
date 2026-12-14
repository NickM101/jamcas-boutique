/** Formatting and date-input helpers shared by the admin screens. */

export const ADMIN_TIME_ZONE = "Africa/Nairobi";

export const WEEKDAY_LABELS = [
	"Sun",
	"Mon",
	"Tue",
	"Wed",
	"Thu",
	"Fri",
	"Sat",
] as const;

/** Date from the API can be a Date (server) or an ISO string (wire). */
function toDate(value: string | Date): Date | null {
	const date = value instanceof Date ? value : new Date(value);
	return Number.isNaN(date.getTime()) ? null : date;
}

export function formatAdminDate(
	value: string | Date | null | undefined,
): string {
	if (!value) {
		return "—";
	}
	const date = toDate(value);
	if (!date) {
		return "—";
	}
	return new Intl.DateTimeFormat("en-KE", {
		dateStyle: "medium",
		timeZone: ADMIN_TIME_ZONE,
	}).format(date);
}

export function formatAdminDateTime(
	value: string | Date | null | undefined,
): string {
	if (!value) {
		return "—";
	}
	const date = toDate(value);
	if (!date) {
		return "—";
	}
	return new Intl.DateTimeFormat("en-KE", {
		dateStyle: "medium",
		timeStyle: "short",
		timeZone: ADMIN_TIME_ZONE,
	}).format(date);
}

/** The database time column is `HH:MM:SS`; time inputs need `HH:MM`. */
export function toTimeInput(value: string | null | undefined): string {
	return value ? value.slice(0, 5) : "";
}

export function channelLabel(channel: string): string {
	switch (channel) {
		case "ONLINE":
			return "Online";
		case "POS":
			return "In-store";
		default:
			return channel;
	}
}

export function statusLabel(status: string): string {
	return status
		.toLowerCase()
		.split("_")
		.map((word) => word.charAt(0).toUpperCase() + word.slice(1))
		.join(" ");
}

/** Local calendar date as the `YYYY-MM-DD` value a date input expects. */
export function toDateInput(date: Date): string {
	const year = date.getFullYear();
	const month = `${date.getMonth() + 1}`.padStart(2, "0");
	const day = `${date.getDate()}`.padStart(2, "0");
	return `${year}-${month}-${day}`;
}

export function daysAgoInput(days: number, now = new Date()): string {
	const date = new Date(now);
	date.setDate(date.getDate() - days);
	return toDateInput(date);
}

const DATE_INPUT = /^(\d{4})-(\d{2})-(\d{2})$/;

function parseDateInput(value: string): Date | null {
	const match = DATE_INPUT.exec(value);
	if (!match) {
		return null;
	}
	const date = new Date(
		Number(match[1]),
		Number(match[2]) - 1,
		Number(match[3]),
	);
	return Number.isNaN(date.getTime()) ? null : date;
}

/**
 * Turn two date-input values into an inclusive range. `from` starts at
 * midnight and `to` ends at the last millisecond of the day so the report
 * covers both selected dates. Returns null for an invalid or reversed range.
 */
export function dateRangeFromInputs(
	fromValue: string,
	toValue: string,
): { from: Date; to: Date } | null {
	const from = parseDateInput(fromValue);
	const to = parseDateInput(toValue);
	if (!from || !to) {
		return null;
	}
	const start = new Date(
		from.getFullYear(),
		from.getMonth(),
		from.getDate(),
		0,
		0,
		0,
		0,
	);
	const end = new Date(
		to.getFullYear(),
		to.getMonth(),
		to.getDate(),
		23,
		59,
		59,
		999,
	);
	if (start > end) {
		return null;
	}
	return { from: start, to: end };
}
