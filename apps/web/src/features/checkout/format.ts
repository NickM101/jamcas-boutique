/**
 * Formatting helpers for the customer checkout.
 *
 * Money is stored and summed as integer minor units everywhere and formatted
 * by the shared storefront helper. Dates arrive as Date objects from the
 * server types but as ISO strings over the wire, so helpers accept both.
 */

import { formatKes } from "@/lib/money";

export const BOUTIQUE_TIME_ZONE = "Africa/Nairobi";

type DateValue = string | Date;

/** Format integer KES minor units for display, e.g. 850000 -> "KES 8,500". */
export function formatMoneyMinor(
	minorUnits: number | null | undefined,
): string {
	return formatKes(minorUnits);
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

/** Month and year in the boutique timezone, e.g. "December 2026". */
export function formatSaleMonth(value: DateValue | null | undefined): string {
	if (!value) {
		return "Date unavailable";
	}
	const date = value instanceof Date ? value : new Date(value);
	if (Number.isNaN(date.getTime())) {
		return "Date unavailable";
	}

	return new Intl.DateTimeFormat("en-KE", {
		month: "long",
		year: "numeric",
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
