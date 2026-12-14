import { describe, expect, it } from "vitest";

import type { LoyaltyRuleView } from "@/features/loyalty/types";

import {
	maxRedeemablePoints,
	parsePointsInput,
	redemptionValueMinor,
	validateRedemption,
} from "./loyalty";

const rule: LoyaltyRuleView = {
	earnRatePointsPerHundred: 1,
	redeemValueMinorPerPoint: 100,
	minRedeemPoints: 100,
	maxRedeemPercent: 50,
};

describe("parsePointsInput", () => {
	it("treats an empty input as zero", () => {
		expect(parsePointsInput("")).toBe(0);
		expect(parsePointsInput("  ")).toBe(0);
	});

	it("accepts whole numbers only", () => {
		expect(parsePointsInput("250")).toBe(250);
		expect(parsePointsInput("12.5")).toBeNull();
		expect(parsePointsInput("-5")).toBeNull();
		expect(parsePointsInput("abc")).toBeNull();
	});
});

describe("maxRedeemablePoints", () => {
	it("is limited by the customer balance", () => {
		expect(
			maxRedeemablePoints({ balance: 500, totalMinor: 1_700_000, rule }),
		).toBe(500);
	});

	it("is limited by the 50% sale cap, floored", () => {
		// 50% of KES 17,000 = KES 8,500 = 8,500 points.
		expect(
			maxRedeemablePoints({ balance: 20_000, totalMinor: 1_700_000, rule }),
		).toBe(8_500);

		// KES 1,699 cap 50% = 849.5 -> 849 points.
		expect(
			maxRedeemablePoints({ balance: 20_000, totalMinor: 169_900, rule }),
		).toBe(849);
	});

	it("is zero without a balance or a sale", () => {
		expect(
			maxRedeemablePoints({ balance: 0, totalMinor: 1_700_000, rule }),
		).toBe(0);
		expect(maxRedeemablePoints({ balance: 500, totalMinor: 0, rule })).toBe(0);
	});
});

describe("redemptionValueMinor", () => {
	it("converts points with integer minor units", () => {
		expect(redemptionValueMinor(250, rule)).toBe(25_000);
		expect(redemptionValueMinor(0, rule)).toBe(0);
		expect(
			redemptionValueMinor(3, { ...rule, redeemValueMinorPerPoint: 150 }),
		).toBe(450);
	});
});

describe("validateRedemption", () => {
	const base = {
		pointsText: "250",
		points: 250,
		balance: 1_000,
		totalMinor: 1_700_000,
		remainingDueMinor: 1_700_000,
		rule,
	};

	it("accepts a valid redemption", () => {
		expect(validateRedemption(base)).toBeNull();
	});

	it("ignores an empty input", () => {
		expect(
			validateRedemption({ ...base, pointsText: "", points: 0 }),
		).toBeNull();
	});

	it("rejects a malformed amount", () => {
		expect(
			validateRedemption({ ...base, pointsText: "2.5", points: null }),
		).toBe("Enter a whole number of points.");
	});

	it("enforces the minimum", () => {
		expect(validateRedemption({ ...base, pointsText: "50", points: 50 })).toBe(
			"Redeem at least 100 points.",
		);
	});

	it("rejects more than the balance", () => {
		expect(
			validateRedemption({
				...base,
				pointsText: "1500",
				points: 1_500,
			}),
		).toBe("The customer does not have enough points.");
	});

	it("rejects more than the sale cap", () => {
		expect(
			validateRedemption({
				...base,
				balance: 20_000,
				pointsText: "9000",
				points: 9_000,
			}),
		).toBe("At most 8,500 points can be redeemed on this sale.");
	});

	it("rejects a value above the balance left after other payments", () => {
		expect(
			validateRedemption({
				...base,
				remainingDueMinor: 10_000,
			}),
		).toBe(
			"The redemption is more than the amount still due after other payments.",
		);
	});

	it("reports missing rules", () => {
		expect(validateRedemption({ ...base, rule: null })).toBe(
			"Loyalty rules are not configured.",
		);
	});
});
