import { z } from "zod";

import { requireRole, type StaffRole } from "../authz";
import { authedProcedure, publicProcedure, router } from "../index";
import * as loyaltyService from "../services/loyalty";
import { runService } from "./errors";

/** Counter roles may attach a customer to a POS sale by phone. */
const POS_LOOKUP_ROLES = [
	"OWNER",
	"MANAGER",
	"SALES",
] as const satisfies readonly StaffRole[];

/** Manual point adjustments are a management action. */
const ADJUST_ROLES = [
	"OWNER",
	"MANAGER",
] as const satisfies readonly StaffRole[];

const staffLookupInput = z.object({
	phone: z.string().trim().min(1).max(30),
});

const adjustInput = z.object({
	customerProfileId: z.uuid(),
	pointsDelta: z
		.number()
		.int()
		.refine((value) => value !== 0, "Points delta must be non-zero"),
	reason: z.string().trim().min(1).max(500),
});

const redemptionPreviewInput = z.object({
	saleTotalMinor: z.number().int().min(0),
	points: z.number().int().min(0),
});

export const loyaltyRouter = router({
	/** Signed-in customer's own balance, rule and recent ledger entries. */
	me: authedProcedure.query(async ({ ctx }) =>
		loyaltyService.getLoyaltySummary(ctx.db, ctx.session.user.id),
	),

	/** Public programme rates for display on the storefront. */
	rules: publicProcedure.query(async ({ ctx }) => {
		const rule = await loyaltyService.getActiveRule(ctx.db);
		if (!rule) {
			return null;
		}
		return {
			earnRatePointsPerHundred: rule.earnRatePointsPerHundred,
			redeemValueMinorPerPoint: rule.redeemValueMinorPerPoint,
			minRedeemPoints: rule.minRedeemPoints,
			maxRedeemPercent: rule.maxRedeemPercent,
			effectiveFrom: rule.effectiveFrom,
			effectiveTo: rule.effectiveTo,
		};
	}),

	/**
	 * Redemption preview for the signed-in customer's checkout UI: value,
	 * maximum redeemable points and the first rule a request violates.
	 */
	redemptionPreview: authedProcedure
		.input(redemptionPreviewInput)
		.query(async ({ ctx, input }) =>
			loyaltyService.previewRedemptionForUser(
				ctx.db,
				ctx.session.user.id,
				input,
			),
		),

	/** Staff POS lookup: profile identity and balance only, by phone. */
	staffLookup: authedProcedure
		.input(staffLookupInput)
		.query(async ({ ctx, input }) => {
			await requireRole(ctx.db, ctx.session, POS_LOOKUP_ROLES);
			return await loyaltyService.lookupCustomersByPhone(ctx.db, input.phone);
		}),

	/** OWNER/MANAGER manual adjustment with a mandatory reason. */
	adjust: authedProcedure
		.input(adjustInput)
		.mutation(async ({ ctx, input }) => {
			await requireRole(ctx.db, ctx.session, ADJUST_ROLES);
			return runService(() =>
				loyaltyService.adjustPoints(ctx.db, {
					...input,
					actorUserId: ctx.session.user.id,
				}),
			);
		}),
});
