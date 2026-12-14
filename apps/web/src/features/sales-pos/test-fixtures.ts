import type {
	LoyaltyCustomer,
	LoyaltyRuleView,
} from "@/features/loyalty/types";

import type { CatalogueProduct, SaleDetail } from "./types";

/** Default programme rule used by the POS tests. */
export function makeLoyaltyRule(
	overrides: Partial<LoyaltyRuleView> = {},
): LoyaltyRuleView {
	return {
		earnRatePointsPerHundred: 1,
		redeemValueMinorPerPoint: 100,
		minRedeemPoints: 100,
		maxRedeemPercent: 50,
		...overrides,
	};
}

export function makeLoyaltyCustomer(
	overrides: Partial<LoyaltyCustomer> = {},
): LoyaltyCustomer {
	return {
		customerProfileId: "cp-1",
		fullName: "Wanjiku Kamau",
		phone: "+254700000001",
		pointsBalance: 500,
		...overrides,
	};
}

/** Test-only fixtures shared by the POS component tests. */
export function makeProduct(
	overrides: Partial<CatalogueProduct> = {},
): CatalogueProduct {
	return {
		id: "prod-1",
		name: "Chuka Wrap Dress",
		styleNumber: "JC-100",
		basePriceMinor: 850_000,
		variants: [
			{
				id: "var-1",
				sku: "JCB-DRESS-M-BLK",
				size: "M",
				colour: "Black",
				priceOverrideMinor: null,
				availability: {
					branchId: "b1",
					onHand: 5,
					reserved: 2,
					available: 3,
				},
			},
			{
				id: "var-2",
				sku: "JCB-DRESS-S-RED",
				size: "S",
				colour: "Red",
				priceOverrideMinor: 900_000,
				availability: {
					branchId: "b1",
					onHand: 0,
					reserved: 0,
					available: 0,
				},
			},
		],
		...overrides,
	};
}

export function makeSale(overrides: Partial<SaleDetail> = {}): SaleDetail {
	return {
		id: "sale-1",
		reference: "SALE-20261214-ABCD1234",
		channel: "POS",
		status: "COMPLETED",
		branch: { id: "b1", name: "Chuka Main" },
		customerProfile: null,
		items: [
			{
				id: "si-1",
				variantId: "var-1",
				quantity: 2,
				unitPriceMinor: 850_000,
				discountMinor: 0,
				lineTotalMinor: 1_700_000,
				skuSnapshot: "JCB-DRESS-M-BLK",
				productNameSnapshot: "Chuka Wrap Dress",
				sizeSnapshot: "M",
				colourSnapshot: "Black",
				units: [
					{
						id: "unit-1",
						serial: "JCB-DRESS-M-BLK-000001",
						status: "SOLD",
						releasedAt: null,
					},
					{
						id: "unit-2",
						serial: "JCB-DRESS-M-BLK-000002",
						status: "SOLD",
						releasedAt: null,
					},
				],
			},
		],
		payments: [
			{
				id: "pay-1",
				method: "CASH",
				status: "SUCCEEDED",
				amountMinor: 1_700_000,
				provider: "MANUAL",
				providerReference: null,
				paidAt: "2026-12-14T09:00:00.000Z",
				createdAt: "2026-12-14T09:00:00.000Z",
			},
		],
		history: [
			{
				id: "hist-1",
				fromStatus: null,
				toStatus: "PENDING_PAYMENT",
				actorUserId: "staff-1",
				reason: "POS sale created",
				createdAt: "2026-12-14T09:00:00.000Z",
			},
			{
				id: "hist-2",
				fromStatus: "PENDING_PAYMENT",
				toStatus: "PAID",
				actorUserId: "staff-1",
				reason: "POS payment recorded",
				createdAt: "2026-12-14T09:00:01.000Z",
			},
		],
		subtotalMinor: 1_700_000,
		discountMinor: 0,
		totalMinor: 1_700_000,
		amountPaidMinor: 1_700_000,
		balanceDueMinor: 0,
		discountReason: null,
		notes: null,
		expiresAt: null,
		completedAt: "2026-12-14T09:00:01.000Z",
		cancelledAt: null,
		createdAt: "2026-12-14T09:00:00.000Z",
		updatedAt: "2026-12-14T09:00:01.000Z",
		...overrides,
	};
}

/** A sale that was created with a deposit and still owes a balance. */
export function makePartialSale(
	overrides: Partial<SaleDetail> = {},
): SaleDetail {
	return makeSale({
		status: "PENDING_PAYMENT",
		amountPaidMinor: 500_000,
		balanceDueMinor: 1_200_000,
		completedAt: null,
		payments: [
			{
				id: "pay-1",
				method: "CASH",
				status: "SUCCEEDED",
				amountMinor: 500_000,
				provider: "MANUAL",
				providerReference: null,
				paidAt: "2026-12-14T09:00:00.000Z",
				createdAt: "2026-12-14T09:00:00.000Z",
			},
		],
		...overrides,
	});
}
