/**
 * Formatting helpers for the customer checkout.
 *
 * Money is stored and summed as integer minor units everywhere; the division
 * below happens only at the display edge. Dates arrive as Date objects from the
 * server types but as ISO strings over the wire, so helpers accept both.
 */

export const BOUTIQUE_TIME_ZONE = "Africa/Nairobi";

const kesFormatter = new Intl.NumberFormat("en-KE", {
	style: "currency",
	currency: "KES",
});

type DateValue = string | Date;

/** Format integer KES minor units for display, e.g. 850000 -> "Ksh 8,500.00". */
export function formatMoneyMinor(
	minorUnits: number | null | undefined,
): string {
	if (
		minorUnits === null ||
		minorUnits === undefined ||
		!Number.isFinite(minorUnits)
	) {
		return "Price unavailable";
	}

	return kesFormatter.format(Math.trunc(minorUnits) / 100);
}

/** Medium date + short time in the boutique timezone, e.g. "14 Dec 2026, 09:00". */
export function formatSaleDateTime(
	value: DateValue | null | undefined,
): string {
	if (!value) {
		return "—";
	}
	const date = value instanceof Date ? value : new Date(value);
	if (Number.isNaN(date.getTime())) {
		return "—";
	}

	return new Intl.DateTimeFormat("en-KE", {
		dateStyle: "medium",
		timeStyle: "short",
		timeZone: BOUTIQUE_TIME_ZONE,
	}).format(date);
}

/** Human label for a variant, e.g. "M · Emerald" or "One size". */
export function formatVariant(
	size: string | null,
	colour: string | null,
): string {
	return [size ?? "One size", colour].filter(Boolean).join(" · ");
}
