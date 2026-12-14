/**
 * POS loyalty helpers. The maths is shared with online checkout, so it lives
 * in the loyalty feature and is re-exported here for the counter screens.
 */

export {
	maxRedeemablePoints,
	parsePointsInput,
	redemptionValueMinor,
	validateRedemption,
} from "@/features/loyalty/redemption";
