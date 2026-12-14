export type BranchOption = {
	id: string;
	name: string;
};

/** View model for one branch inventory row (matches inventory.listByBranch). */
export type InventoryRow = {
	inventoryId: string;
	variantId: string;
	sku: string;
	productName: string;
	styleNumber: string;
	size: string | null;
	colour: string | null;
	quantityOnHand: number;
	quantityReserved: number;
	available: number;
	reorderLevel: number;
	updatedAt: string | Date;
};

export type AdjustStockValues = {
	quantityDelta: number;
	reasonCode: string;
	note?: string;
};

export type ReceiveStockValues = {
	quantity: number;
	reference: string;
	note?: string;
};
