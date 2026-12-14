import { describe, expect, it } from "vitest";

import {
	formatLoyaltyDate,
	formatPoints,
	formatPointsDelta,
	LOYALTY_TRANSACTION_LABELS,
} from "./format";

describe("loyalty formatting", () => {
	it("groups points", () => {
		expect(formatPoints(0)).toBe("0");
		expect(formatPoints(1250)).toBe("1,250");
	});

	it("signs ledger deltas", () => {
		expect(formatPointsDelta(120)).toBe("+120");
		expect(formatPointsDelta(-100)).toBe("-100");
		expect(formatPointsDelta(0)).toBe("0");
	});

	it("labels every ledger type", () => {
		expect(LOYALTY_TRANSACTION_LABELS).toEqual({
			EARN: "Earned",
			REDEEM: "Redeemed",
			EXPIRE: "Expired",
			ADJUST: "Adjusted",
			REVERSE: "Reversed",
		});
	});

	it("formats dates and falls back for invalid values", () => {
		expect(formatLoyaltyDate("2026-12-14T09:00:00.000Z")).toMatch(
			/14 Dec 2026/,
		);
		expect(formatLoyaltyDate("not-a-date")).toBe("—");
	});
});
