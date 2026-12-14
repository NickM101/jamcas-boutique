import type { PriorityFeeStatus } from "@/components/priority-fee-badge";

export type ReservationStatus =
	| "PENDING"
	| "CONFIRMED"
	| "READY"
	| "COMPLETED"
	| "CANCELLED"
	| "EXPIRED"
	| "NO_SHOW";

export type ReservationItemStatus = "ALLOCATED" | "RELEASED" | "CONSUMED";

export type AppointmentStatus =
	"SCHEDULED" | "COMPLETED" | "CANCELLED" | "NO_SHOW";

export type BranchOption = {
	id: string;
	name: string;
};

/** One reservation line with its catalogue and allocation state. */
export type ReservationItemView = {
	id: string;
	variantId: string;
	quantity: number;
	status: ReservationItemStatus;
	sku: string;
	size: string | null;
	colour: string | null;
	productName: string;
	styleNumber: string;
};

export type ReservationCustomerView = {
	id: string;
	userId: string;
	fullName: string | null;
	phone: string | null;
};

export type ReservationAppointmentView = {
	id: string;
	branchId: string;
	startAt: string | Date;
	endAt: string | Date;
	status: AppointmentStatus;
};

/** View model for one reservation (matches reservations.staffList). */
export type ReservationListItem = {
	id: string;
	reference: string;
	status: ReservationStatus;
	expiresAt: string | Date | null;
	notes: string | null;
	priorityFeeStatus: PriorityFeeStatus;
	priorityFeeMinor: number;
	createdAt: string | Date;
	updatedAt: string | Date;
	appointment: ReservationAppointmentView;
	branch: BranchOption;
	customerProfile: ReservationCustomerView;
	items: ReservationItemView[];
};

export type ReservationHistoryEntry = {
	id: string;
	fromStatus: ReservationStatus | null;
	toStatus: ReservationStatus;
	actorUserId: string | null;
	reason: string | null;
	createdAt: string | Date;
};

/** One allocation and the inventory row identity behind it. */
export type ReservationAllocationView = {
	id: string;
	inventoryId: string;
	branchId: string;
	branchName: string;
	variantId: string;
	sku: string;
	size: string | null;
	colour: string | null;
	quantity: number;
	releasedAt: string | Date | null;
	/** Physical units behind the hold; released links stay for audit. */
	units: Array<{
		id: string;
		serial: string;
		status: "IN_STOCK" | "RESERVED" | "SOLD" | "IN_TRANSFER" | "DAMAGED";
		releasedAt: string | Date | null;
	}>;
};

/** Detail view model (matches reservations.staffGet). */
export type ReservationDetail = ReservationListItem & {
	allocations: ReservationAllocationView[];
	history: ReservationHistoryEntry[];
};
