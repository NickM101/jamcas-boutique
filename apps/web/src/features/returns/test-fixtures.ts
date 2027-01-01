import type { ReturnDetail, ReturnSummary, SaleForReturn } from "./types";

/** Test-only fixtures shared by the returns component tests. */

const NOW = "2026-12-14T09:00:00.000Z";

export function makeSaleForReturn(
	overrides: Partial<SaleForReturn> = {},
): SaleForReturn {
	return {
		id: "sale-1",
		reference: "SALE-20261214-ABCD1234",
		idempotencyKey: "sale-key-1",
		channel: "ONLINE",
		branchId: "b1",
		customerProfileId: "cp-1",
		createdByUserId: null,
		status: "COMPLETED",
		subtotalMinor: 1_700_000,
		discountMinor: 0,
		totalMinor: 1_700_000,
		loyaltyPointsRequested: 0,
		loyaltyValueMinor: 0,
		priorityCreditMinor: 0,
		amountPaidMinor: 1_700_000,
		balanceDueMinor: 0,
		discountReason: null,
		expiresAt: null,
		completedAt: NOW,
		cancelledAt: null,
		notes: null,
		createdAt: NOW,
		updatedAt: NOW,
		branch: { id: "b1", name: "Chuka Main" },
		customerProfile: {
			id: "cp-1",
			userId: "user-1",
			fullName: "Wanjiku Kamau",
			phone: "+254700000001",
		},
		items: [
			{
				id: "si-1",
				saleId: "sale-1",
				variantId: "var-1",
				quantity: 2,
				unitPriceMinor: 850_000,
				discountMinor: 0,
				lineTotalMinor: 1_700_000,
				skuSnapshot: "JCB-DRESS-M-BLK",
				productNameSnapshot: "Chuka Wrap Dress",
				sizeSnapshot: "M",
				colourSnapshot: "Black",
				productSlug: "chuka-wrap-dress",
				image: null,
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
		payments: [],
		history: [],
		...overrides,
	};
}

export function makeReturnSummary(
	overrides: Partial<ReturnSummary> = {},
): ReturnSummary {
	return {
		id: "ret-1",
		reference: "RET-20261214-ABCD1234",
		saleId: "sale-1",
		branchId: "b1",
		customerProfileId: "cp-1",
		status: "REQUESTED",
		reason: "The dress is too small",
		requestedByUserId: "user-1",
		processedByUserId: null,
		approvedAt: null,
		rejectedAt: null,
		receivedAt: null,
		completedAt: null,
		cancelledAt: null,
		notes: null,
		createdAt: NOW,
		updatedAt: NOW,
		saleReference: "SALE-20261214-ABCD1234",
		branchName: "Chuka Main",
		customerFullName: "Wanjiku Kamau",
		itemQuantity: 2,
		refundTotalMinor: 1_700_000,
		...overrides,
	};
}

export function makeReturnDetail(
	overrides: Partial<ReturnDetail> = {},
): ReturnDetail {
	return {
		id: "ret-1",
		reference: "RET-20261214-ABCD1234",
		saleId: "sale-1",
		branchId: "b1",
		customerProfileId: "cp-1",
		status: "REQUESTED",
		reason: "The dress is too small",
		requestedByUserId: "user-1",
		processedByUserId: null,
		approvedAt: null,
		rejectedAt: null,
		receivedAt: null,
		completedAt: null,
		cancelledAt: null,
		notes: null,
		createdAt: NOW,
		updatedAt: NOW,
		sale: {
			id: "sale-1",
			reference: "SALE-20261214-ABCD1234",
			status: "COMPLETED",
			totalMinor: 1_700_000,
			completedAt: NOW,
		},
		branch: { id: "b1", name: "Chuka Main" },
		customerProfile: {
			id: "cp-1",
			userId: "user-1",
			fullName: "Wanjiku Kamau",
			phone: "+254700000001",
		},
		items: [
			{
				id: "ri-1",
				returnId: "ret-1",
				saleItemId: "si-1",
				variantId: "var-1",
				quantity: 2,
				condition: "SELLABLE",
				restock: true,
				unitRefundMinor: 850_000,
				refundMinor: 1_700_000,
				saleItem: {
					skuSnapshot: "JCB-DRESS-M-BLK",
					productNameSnapshot: "Chuka Wrap Dress",
					sizeSnapshot: "M",
					colourSnapshot: "Black",
					soldQuantity: 2,
					lineTotalMinor: 1_700_000,
				},
				units: [
					{
						id: "unit-1",
						serial: "JCB-DRESS-M-BLK-000001",
						status: "IN_STOCK",
						releasedAt: NOW,
					},
				],
			},
		],
		refunds: [],
		history: [
			{
				id: "rh-1",
				returnId: "ret-1",
				fromStatus: null,
				toStatus: "REQUESTED",
				actorUserId: "user-1",
				reason: "Return requested",
				createdAt: NOW,
			},
		],
		...overrides,
	};
}
