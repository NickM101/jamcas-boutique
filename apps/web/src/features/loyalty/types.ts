/**
 * View models for the customer loyalty account and POS redemption.
 *
 * The API returns full database rows; the UI only depends on the fields it
 * displays so fixtures and components stay small.
 */

export type LoyaltyRuleView = {
	earnRatePointsPerHundred: number;
	redeemValueMinorPerPoint: number;
	minRedeemPoints: number;
	maxRedeemPercent: number;
};

export type LoyaltyTransactionType =
	"EARN" | "REDEEM" | "EXPIRE" | "ADJUST" | "REVERSE";

export type LoyaltyTransactionView = {
	id: string;
	type: LoyaltyTransactionType;
	pointsDelta: number;
	balanceAfter: number;
	reason: string | null;
	createdAt: string | Date;
};

export type LoyaltySummaryView = {
	pointsBalance: number;
	rule: LoyaltyRuleView | null;
	transactions: LoyaltyTransactionView[];
};

/** Identity and balance returned by the staff POS lookup. */
export type LoyaltyCustomer = {
	customerProfileId: string;
	fullName: string | null;
	phone: string | null;
	pointsBalance: number;
};
