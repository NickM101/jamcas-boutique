import type { Database } from "@jamcas-boutique/db";
import { loyaltyRules } from "@jamcas-boutique/db/schema/loyalty";
import { desc } from "drizzle-orm";

import { ServiceError } from "../errors";
import { recordAudit } from "./audit";
import { auditValue } from "./shared";

export async function listLoyaltyRules(db: Database) {
	return await db
		.select()
		.from(loyaltyRules)
		.orderBy(desc(loyaltyRules.effectiveFrom), desc(loyaltyRules.createdAt));
}

export type CreateLoyaltyRuleInput = {
	earnRatePointsPerHundred: number;
	redeemValueMinorPerPoint: number;
	minRedeemPoints: number;
	maxRedeemPercent: number;
	effectiveFrom: Date;
	effectiveTo?: Date | null;
	actorUserId: string;
};

/**
 * Append a new effective-dated rule (A-005). Existing rules are never
 * updated: the active rule is the latest row whose window contains the time.
 */
export async function createLoyaltyRule(
	db: Database,
	input: CreateLoyaltyRuleInput,
) {
	if (input.effectiveTo && input.effectiveTo <= input.effectiveFrom) {
		throw new ServiceError(
			"BAD_REQUEST",
			"The effective window must end after it starts",
		);
	}

	return await db.transaction(async (tx) => {
		const [rule] = await tx
			.insert(loyaltyRules)
			.values({
				earnRatePointsPerHundred: input.earnRatePointsPerHundred,
				redeemValueMinorPerPoint: input.redeemValueMinorPerPoint,
				minRedeemPoints: input.minRedeemPoints,
				maxRedeemPercent: input.maxRedeemPercent,
				effectiveFrom: input.effectiveFrom,
				effectiveTo: input.effectiveTo ?? null,
			})
			.returning();
		if (!rule) {
			throw new ServiceError("CONFLICT", "Loyalty rule could not be created");
		}

		await recordAudit(tx, {
			actorUserId: input.actorUserId,
			action: "loyaltyRule.create",
			entityType: "loyalty_rule",
			entityId: rule.id,
			after: auditValue(rule),
		});

		return rule;
	});
}
