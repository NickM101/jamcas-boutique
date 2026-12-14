/**
 * Formatting helpers for customer reservations.
 *
 * Dates arrive as Date objects from the server types but as ISO strings over
 * the wire, so every helper accepts both. Times are shown in the boutique's
 * timezone by default so a customer abroad still sees the branch's local
 * fitting time.
 */

export const BOUTIQUE_TIME_ZONE = "Africa/Nairobi";

type DateValue = string | Date;

function toDate(value: DateValue): Date | null {
	const date = value instanceof Date ? value : new Date(value);
	return Number.isNaN(date.getTime()) ? null : date;
}

/** Medium date + short time, e.g. "14 Dec 2026, 09:00". */
export function formatAppointmentDateTime(
	value: DateValue,
	timeZone: string = BOUTIQUE_TIME_ZONE,
): string {
	const date = toDate(value);
	if (!date) {
		return "—";
	}

	return new Intl.DateTimeFormat("en-KE", {
		dateStyle: "medium",
		timeStyle: "short",
		timeZone,
	}).format(date);
}

/** Time only, used by the slot picker. */
export function formatSlotTime(value: DateValue, timeZone: string): string {
	const date = toDate(value);
	if (!date) {
		return "—";
	}

	return new Intl.DateTimeFormat("en-KE", {
		hour: "2-digit",
		minute: "2-digit",
		hourCycle: "h23",
		timeZone,
	}).format(date);
}

/** Today's calendar date in the branch timezone, as `YYYY-MM-DD`. */
export function todayIsoDate(
	timeZone: string = BOUTIQUE_TIME_ZONE,
	now: Date = new Date(),
): string {
	const parts = new Intl.DateTimeFormat("en-CA", {
		timeZone,
		year: "numeric",
		month: "2-digit",
		day: "2-digit",
	}).formatToParts(now);
	const value = (type: string) =>
		parts.find((part) => part.type === type)?.value ?? "";

	return `${value("year")}-${value("month")}-${value("day")}`;
}

/** Stable key for a slot instant, whether it is a Date or an ISO string. */
export function slotKey(value: DateValue): string {
	const date = toDate(value);
	return date ? date.toISOString() : String(value);
}

/** Clamp a typed quantity to at least one and at most the API's availability. */
export function capQuantity(value: number, available: number): number {
	const whole = Number.isFinite(value) ? Math.trunc(value) : 1;
	return Math.min(Math.max(whole, 1), Math.max(available, 1));
}

export function formatVariant(
	size: string | null,
	colour: string | null,
): string {
	return [size ?? "One size", colour].filter(Boolean).join(" · ");
}
