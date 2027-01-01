/**
 * View models for the staff POS screen. Money is always integer minor units
 * from the API; only the UI edge converts to KES for display.
 */

export type BranchOption = {
	id: string;
	name: string;
};

export type VariantAvailability = {
	/** Null when the API aggregates stock across every active branch. */
	branchId: string | null;
	onHand: number;
	reserved: number;
	available: number;
	byBranch?: { branchId: string; branchName: string; available: number }[];
};

/** One sellable variant with branch availability (matches catalogue.listProducts). */
export type CatalogueVariant = {
	id: string;
	sku: string;
	size: string | null;
	colour: string | null;
	priceOverrideMinor: number | null;
	availability: VariantAvailability | null;
};

export type CatalogueProduct = {
	id: string;
	name: string;
	styleNumber: string;
	basePriceMinor: number;
	variants: CatalogueVariant[];
};

/** One line in the in-progress sale. */
export type CartLine = {
	variantId: string;
	sku: string;
	productName: string;
	size: string | null;
	colour: string | null;
	unitPriceMinor: number;
	quantity: number;
	/** Stock the API reports as available at the selected branch. */
	available: number;
	/** Quantity already held by the reservation being converted, if any. */
	heldQuantity: number;
};

export type PosPaymentMethod = "CASH" | "MPESA";

/** A payment row being edited; amount is the KES text the staff member typed. */
export type PaymentDraft = {
	key: string;
	method: PosPaymentMethod;
	amount: string;
};

export type SaleStatus =
	"PENDING_PAYMENT" | "PAID" | "COMPLETED" | "CANCELLED" | "EXPIRED";

export type SaleChannel = "ONLINE" | "POS";

export type PaymentMethod = PosPaymentMethod | "CARD" | "LOYALTY";

export type SaleItemUnit = {
	id: string;
	serial: string;
	status: "IN_STOCK" | "RESERVED" | "SOLD" | "IN_TRANSFER" | "DAMAGED";
	releasedAt: string | Date | null;
};

export type SaleItem = {
	id: string;
	variantId: string;
	quantity: number;
	unitPriceMinor: number;
	discountMinor: number;
	lineTotalMinor: number;
	skuSnapshot: string;
	productNameSnapshot: string;
	sizeSnapshot: string | null;
	colourSnapshot: string | null;
	/** Physical units behind the line (serialized variants). */
	units?: SaleItemUnit[];
};

export type SalePayment = {
	id: string;
	method: PaymentMethod;
	status: "PENDING" | "SUCCEEDED" | "FAILED";
	amountMinor: number;
	provider: string | null;
	providerReference: string | null;
	paidAt: string | Date | null;
	createdAt: string | Date;
};

export type SaleHistoryEntry = {
	id: string;
	fromStatus: SaleStatus | null;
	toStatus: SaleStatus;
	actorUserId: string | null;
	reason: string | null;
	createdAt: string | Date;
};

export type SaleCustomer = {
	id: string;
	userId: string;
	fullName: string | null;
	phone: string | null;
};

/** One sale as returned by sales.createPos/staffGet/staffList. */
export type SaleDetail = {
	id: string;
	reference: string;
	channel: SaleChannel;
	status: SaleStatus;
	branch: BranchOption;
	customerProfile: SaleCustomer | null;
	items: SaleItem[];
	payments: SalePayment[];
	history: SaleHistoryEntry[];
	subtotalMinor: number;
	discountMinor: number;
	totalMinor: number;
	amountPaidMinor: number;
	balanceDueMinor: number;
	discountReason: string | null;
	notes: string | null;
	expiresAt: string | Date | null;
	completedAt: string | Date | null;
	cancelledAt: string | Date | null;
	createdAt: string | Date;
	updatedAt: string | Date;
};

/** Minimal reservation shape used to prefill a POS sale. */
export type ReservationPrefill = {
	id: string;
	reference: string;
	status: string;
	branch: BranchOption;
	customerProfile: SaleCustomer;
	items: Array<{
		id: string;
		variantId: string;
		quantity: number;
		status: string;
		sku: string;
		size: string | null;
		colour: string | null;
		productName: string;
	}>;
};

export type CreatePosValues = {
	branchId: string;
	idempotencyKey: string;
	items: Array<{ variantId: string; quantity: number }>;
	payments: Array<{ method: PosPaymentMethod; amountMinor: number }>;
	customerProfileId?: string;
	loyaltyPoints?: number;
	reservationId?: string;
	discountMinor?: number;
	discountReason?: string;
	notes?: string;
};
