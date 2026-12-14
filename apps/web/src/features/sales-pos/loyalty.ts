/**
 * Loyalty redemption rules for the POS screen.
 *
 * Points and money are whole numbers: points are integers, money is integer
 * KES minor units. The API is authoritative and re-checks every rule inside
 * the sale transaction; these helpers only keep the counter UI honest.
 */

import { formatPoints } from "@/features/loyalty/format";
import type { LoyaltyRuleView } from "@/features/loyalty/types";

/** Parse typed points: empty means zero, otherwise a whole non-negative number. */
export function parsePointsInput(value: string): number | null {
	const trimmed = value.trim();
	if (trimmed === "") {
		return 0;
	}
	if (!/^\d+$/.test(trimmed)) {
		return null;
	}
	const points = Number(trimmed);
	return Number.isSafeInteger(points) ? points : null;
}

/** The most points redeemable on a sale: balance and the percentage cap. */
export function maxRedeemablePoints(input: {
	balance: number;
	totalMinor: number;
	rule: LoyaltyRuleView;
}): number {
	const { balance, totalMinor, rule } = input;
	if (balance <= 0 || totalMinor <= 0 || rule.redeemValueMinorPerPoint <= 0) {
		return 0;
	}

	const maxValueMinor = Math.floor((totalMinor * rule.maxRedeemPercent) / 100);
	return Math.max(
		0,
		Math.min(
			balance,
			Math.floor(maxValueMinor / rule.redeemValueMinorPerPoint),
		),
	);
}

/** Redemption value in integer minor units for a points amount. */
export function redemptionValueMinor(
	points: number,
	rule: LoyaltyRuleView,
): number {
	if (points <= 0) {
		return 0;
	}
	return Math.trunc(points) * rule.redeemValueMinorPerPoint;
}

/**
 * First problem with the typed redemption, or null when it can be submitted.
 * `remainingDueMinor` is the sale balance after the cash/M-Pesa rows, because
 * the API records loyalty as tender on top of those payments.
 */
export function validateRedemption(input: {
	pointsText: string;
	points: number | null;
	balance: number;
	totalMinor: number;
	remainingDueMinor: number;
	rule: LoyaltyRuleView | null;
}): string | null {
	if (input.pointsText.trim() === "") {
		return null;
	}
	if (!input.rule) {
		return "Loyalty rules are not configured.";
	}
	if (input.points === null) {
		return "Enter a whole number of points.";
	}
	if (input.points <= 0) {
		return "Enter at least one point to redeem.";
	}
	if (input.points > input.balance) {
		return "The customer does not have enough points.";
	}

	const maxPoints = maxRedeemablePoints({
		balance: input.balance,
		totalMinor: input.totalMinor,
		rule: input.rule,
	});
	if (input.points > maxPoints) {
		return `At most ${formatPoints(maxPoints)} points can be redeemed on this sale.`;
	}
	if (input.points < input.rule.minRedeemPoints) {
		return `Redeem at least ${formatPoints(input.rule.minRedeemPoints)} points.`;
	}

	const valueMinor = redemptionValueMinor(input.points, input.rule);
	if (valueMinor > input.remainingDueMinor) {
		return "The redemption is more than the amount still due after other payments.";
	}

	return null;
}
