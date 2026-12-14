export type TransferStatus =
	"PENDING" | "DISPATCHED" | "RECEIVED" | "CANCELLED";

export type TransferAction = "dispatch" | "receive" | "cancel";

export type TransferItemView = {
	id: string;
	sku: string;
	size: string | null;
	colour: string | null;
	quantity: number;
	product: {
		name: string;
		styleNumber: string;
	};
};

/** View model for one transfer (matches transfers.list / transfers.get). */
export type TransferView = {
	id: string;
	reference: string;
	status: TransferStatus;
	fromBranch: { id: string; name: string };
	toBranch: { id: string; name: string };
	createdAt: string | Date;
	dispatchedAt: string | Date | null;
	receivedAt: string | Date | null;
	cancelledAt: string | Date | null;
	items: TransferItemView[];
};

export type BranchOption = {
	id: string;
	name: string;
};

/** A variant with source-branch availability, used by the create form. */
export type SourceVariant = {
	variantId: string;
	sku: string;
	productName: string;
	size: string | null;
	colour: string | null;
	available: number;
	trackingMode: "QUANTITY" | "SERIALIZED";
};

export type CreateTransferValues = {
	fromBranchId: string;
	toBranchId: string;
	items: {
		variantId: string;
		quantity: number;
		/** SERIALIZED variants: exactly one IN_STOCK unit per quantity. */
		unitIds?: string[];
	}[];
};
