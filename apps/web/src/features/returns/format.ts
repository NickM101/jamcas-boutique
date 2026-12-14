/**
 * Formatting helpers for returns.
 *
 * Money is always integer KES minor units and is formatted by the shared
 * storefront helper. Dates arrive as Date objects from the server types but as
 * ISO strings over the wire, so helpers accept both.
 */

import { formatKes } from "@/lib/money";

import type { ReturnDetail, ReturnItem, ReturnSummary } from "./types";

export const BOUTIQUE_TIME_ZONE = "Africa/Nairobi";

type DateValue = string | Date;

/** Format integer KES minor units for display, e.g. 850000 -> "KES 8,500". */
export function formatReturnMoney(
	minorUnits: number | null | undefined,
): string {
	return formatKes(minorUnits);
}

/** Medium date + short time in the boutique timezone. */
export function formatReturnDateTime(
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

/** Medium date only, for the 14-day return window copy. */
export function formatReturnDate(value: DateValue | null | undefined): string {
	if (!value) {
		return "—";
	}
	const date = value instanceof Date ? value : new Date(value);
	if (Number.isNaN(date.getTime())) {
		return "—";
	}

	return new Intl.DateTimeFormat("en-KE", {
		dateStyle: "medium",
		timeZone: BOUTIQUE_TIME_ZONE,
	}).format(date);
}

/** Total pieces on a return summary. */
export function summaryItemCount(summary: ReturnSummary): number {
	return summary.itemQuantity;
}

/** Refund total recorded on a return summary. */
export function summaryRefundTotal(summary: ReturnSummary): number {
	return summary.refundTotalMinor;
}

/** Refund total from the return lines (the detail's per-item snapshots). */
export function detailRefundTotal(detail: ReturnDetail): number {
	return detail.items.reduce((sum, item) => sum + item.refundMinor, 0);
}

/** Pieces that will go back on the shelf when the return is received. */
export function restockableQuantity(items: readonly ReturnItem[]): number {
	return items
		.filter((item) => item.condition === "SELLABLE" && item.restock)
		.reduce((sum, item) => sum + item.quantity, 0);
}

/** Pieces that stay out of stock (damaged or explicitly not restocked). */
export function nonRestockableQuantity(items: readonly ReturnItem[]): number {
	return items
		.filter((item) => item.condition !== "SELLABLE" || !item.restock)
		.reduce((sum, item) => sum + item.quantity, 0);
}

/** Human label for a variant, e.g. "M · Emerald" or "One size". */
export function formatReturnVariant(
	size: string | null,
	colour: string | null,
): string {
	return [size ?? "One size", colour].filter(Boolean).join(" · ");
}
