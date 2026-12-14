import type { ReservationDetail, ReservationListItem } from "./types";

/** Test-only fixtures shared by reservation-admin component tests. */
export function makeReservation(
	overrides: Partial<ReservationListItem> = {},
): ReservationListItem {
	return {
		id: "rsv-1",
		reference: "RSV-20261214-ABCD1234",
		status: "CONFIRMED",
		expiresAt: "2999-12-14T12:00:00.000Z",
		notes: null,
		priorityFeeStatus: "NONE",
		priorityFeeMinor: 0,
		createdAt: "2026-12-10T08:00:00.000Z",
		updatedAt: "2026-12-10T08:00:00.000Z",
		appointment: {
			id: "apt-1",
			branchId: "b1",
			startAt: "2026-12-14T10:30:00.000Z",
			endAt: "2026-12-14T11:15:00.000Z",
			status: "SCHEDULED",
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
				id: "item-1",
				variantId: "var-1",
				quantity: 2,
				status: "ALLOCATED",
				sku: "JCB-DRESS-M-BLK",
				size: "M",
				colour: "Black",
				productName: "Chuka Wrap Dress",
				styleNumber: "JC-100",
			},
			{
				id: "item-2",
				variantId: "var-2",
				quantity: 1,
				status: "ALLOCATED",
				sku: "JCB-SHOES-38-TAN",
				size: "38",
				colour: "Tan",
				productName: "Lane Sandals",
				styleNumber: "JC-200",
			},
		],
		...overrides,
	};
}

export function makeDetail(
	overrides: Partial<ReservationDetail> = {},
): ReservationDetail {
	return {
		...makeReservation(),
		status: "READY",
		allocations: [
			{
				id: "alloc-1",
				inventoryId: "inv-1",
				branchId: "b1",
				branchName: "Chuka Main",
				variantId: "var-1",
				sku: "JCB-DRESS-M-BLK",
				size: "M",
				colour: "Black",
				quantity: 2,
				releasedAt: null,
				units: [
					{
						id: "unit-1",
						serial: "JCB-DRESS-M-BLK-000001",
						status: "RESERVED",
						releasedAt: null,
					},
					{
						id: "unit-2",
						serial: "JCB-DRESS-M-BLK-000002",
						status: "RESERVED",
						releasedAt: null,
					},
				],
			},
			{
				id: "alloc-2",
				inventoryId: "inv-2",
				branchId: "b1",
				branchName: "Chuka Main",
				variantId: "var-2",
				sku: "JCB-SHOES-38-TAN",
				size: "38",
				colour: "Tan",
				quantity: 1,
				releasedAt: "2026-12-14T10:00:00.000Z",
				units: [
					{
						id: "unit-3",
						serial: "JCB-SHOES-38-TAN-000001",
						status: "RESERVED",
						releasedAt: "2026-12-14T10:00:00.000Z",
					},
				],
			},
		],
		history: [
			{
				id: "hist-1",
				fromStatus: null,
				toStatus: "CONFIRMED",
				actorUserId: "user-1",
				reason: "Reservation created",
				createdAt: "2026-12-10T08:00:00.000Z",
			},
			{
				id: "hist-2",
				fromStatus: "CONFIRMED",
				toStatus: "READY",
				actorUserId: "staff-1",
				reason: "Garments pressed",
				createdAt: "2026-12-14T09:00:00.000Z",
			},
		],
		...overrides,
	};
}
