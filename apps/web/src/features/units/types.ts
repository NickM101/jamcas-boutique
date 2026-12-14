/** Shared view types for serialized garment units (U-001..U-008). */

export type UnitStatus =
	"IN_STOCK" | "RESERVED" | "SOLD" | "IN_TRANSFER" | "DAMAGED";

export const UNIT_STATUSES: readonly UnitStatus[] = [
	"IN_STOCK",
	"RESERVED",
	"SOLD",
	"IN_TRANSFER",
	"DAMAGED",
];

export type BranchOption = {
	id: string;
	name: string;
};

/** One garment unit with its catalogue identity (matches the unit list APIs). */
export type GarmentUnitView = {
	id: string;
	variantId: string;
	branchId: string;
	serial: string;
	manufacturerCode: string | null;
	status: UnitStatus;
	receivedAt: string | Date;
	soldAt: string | Date | null;
	notes: string | null;
	createdAt: string | Date;
	updatedAt: string | Date;
	sku: string;
	size: string | null;
	colour: string | null;
	product: {
		id: string;
		name: string;
		styleNumber: string;
	};
};

export type UnitList = {
	items: GarmentUnitView[];
	total: number;
};

export type ReceiveUnitsValues = {
	branchId: string;
	quantity: number;
	/** Explicit serials; omitted means the API generates them from the SKU. */
	serials?: string[];
	/** One optional manufacturer code per unit. */
	manufacturerCodes?: (string | null)[];
	reference: string;
	note?: string;
};

export type UnitAccountRole = {
	role: "OWNER" | "MANAGER" | "SALES" | "INVENTORY";
	branchId: string | null;
	branchName: string | null;
};
