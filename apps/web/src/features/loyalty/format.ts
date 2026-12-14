/**
 * Formatting helpers for loyalty points and ledger entries.
 *
 * Points are whole numbers, never money, so they are grouped but never given a
 * currency prefix. Dates arrive as Date objects from the server types but as
 * ISO strings over the wire, so helpers accept both.
 */

import type { LoyaltyTransactionType } from "./types";

export const LOYALTY_TIME_ZONE = "Africa/Nairobi";

export const LOYALTY_TRANSACTION_LABELS: Record<
	LoyaltyTransactionType,
	string
> = {
	EARN: "Earned",
	REDEEM: "Redeemed",
	EXPIRE: "Expired",
	ADJUST: "Adjusted",
	REVERSE: "Reversed",
};

const pointsFormatter = new Intl.NumberFormat("en-KE");

/** Group a points amount, e.g. 1250 -> "1,250". */
export function formatPoints(points: number): string {
	return pointsFormatter.format(Math.trunc(points));
}

/** Signed ledger delta, e.g. +120, -100 or 0. */
export function formatPointsDelta(delta: number): string {
	const prefix = delta > 0 ? "+" : "";
	return `${prefix}${formatPoints(delta)}`;
}

/** Medium date + short time in the boutique timezone, e.g. "14 Dec 2026, 12:00". */
export function formatLoyaltyDate(value: string | Date): string {
	const date = value instanceof Date ? value : new Date(value);
	if (Number.isNaN(date.getTime())) {
		return "—";
	}

	return new Intl.DateTimeFormat("en-KE", {
		dateStyle: "medium",
		timeStyle: "short",
		timeZone: LOYALTY_TIME_ZONE,
	}).format(date);
}
