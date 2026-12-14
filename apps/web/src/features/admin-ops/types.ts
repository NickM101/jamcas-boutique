/** View models for the administration screens (FR-14, A-001..A-009). */

export type StaffRole = "OWNER" | "MANAGER" | "SALES" | "INVENTORY";

export const STAFF_ROLES: readonly StaffRole[] = [
	"OWNER",
	"MANAGER",
	"SALES",
	"INVENTORY",
];

/** One `user_roles` assignment with its branch name resolved. */
export type RoleAssignmentView = {
	id?: string;
	userId?: string;
	role: StaffRole;
	branchId: string | null;
	branchName: string | null;
};

export type AdminBranch = {
	id: string;
	name: string;
	address: string | null;
	phone: string | null;
	active: boolean;
	createdAt?: string | Date;
	updatedAt?: string | Date;
};

export type BranchSettingsView = {
	id?: string;
	branchId: string;
	timezone: string;
	openingTime: string;
	closingTime: string;
	closedWeekdays: number[];
	appointmentSlotMinutes: number;
	fittingCapacity: number;
	holdGraceMinutes: number;
	pendingExpiryHours: number;
	requiresReservationConfirmation: boolean;
	maxDiscountPercent: number;
	onlineSaleHoldMinutes: number;
};

export type LoyaltyRuleView = {
	id: string;
	earnRatePointsPerHundred: number;
	redeemValueMinorPerPoint: number;
	minRedeemPoints: number;
	maxRedeemPercent: number;
	effectiveFrom: string | Date;
	effectiveTo: string | Date | null;
	createdAt: string | Date;
};

export type AdminUserRole = RoleAssignmentView & {
	id: string;
	userId: string;
};

export type AdminUser = {
	id: string;
	name: string;
	email: string;
	createdAt: string | Date;
	roles: AdminUserRole[];
};

export type CustomerSummary = {
	id: string;
	userId: string;
	fullName: string | null;
	displayName: string;
	phone: string | null;
	email: string;
	engagementOptOut: boolean;
	createdAt: string | Date;
	reservationCount: number;
	saleCount: number;
};

export type CustomerReservationReference = {
	id: string;
	reference: string;
	status: string;
	expiresAt: string | Date | null;
	createdAt: string | Date;
};

export type CustomerSaleReference = {
	id: string;
	reference: string;
	status: string;
	channel: string;
	totalMinor: number;
	amountPaidMinor: number;
	balanceDueMinor: number;
	createdAt: string | Date;
};

export type CustomerDetail = CustomerSummary & {
	recentReservations: CustomerReservationReference[];
	recentSales: CustomerSaleReference[];
};

export type SalesSummaryView = {
	totals: {
		saleCount: number;
		grossMinor: number;
		discountsMinor: number;
		paidMinor: number;
		outstandingMinor: number;
	};
	byBranch: Array<{
		branchId: string;
		branchName: string;
		saleCount: number;
		grossMinor: number;
		discountsMinor: number;
		paidMinor: number;
		outstandingMinor: number;
	}>;
	byChannel: Array<{
		channel: string;
		saleCount: number;
		grossMinor: number;
		paidMinor: number;
	}>;
	byDay: Array<{
		day: string;
		saleCount: number;
		grossMinor: number;
		paidMinor: number;
	}>;
};

export type TopProductView = {
	variantId: string;
	sku: string;
	productName: string;
	quantitySold: number;
	revenueMinor: number;
};

export type OutstandingSaleView = {
	id: string;
	reference: string;
	status: string;
	channel: string;
	branchId: string;
	branchName: string;
	customerProfileId: string | null;
	customerName: string | null;
	customerAccountName: string | null;
	totalMinor: number;
	amountPaidMinor: number;
	balanceDueMinor: number;
	createdAt: string | Date;
	expiresAt: string | Date | null;
};

export type ReservationStatusCount = {
	status: string;
	total: number;
};

export type AuditLogView = {
	id: string;
	actorUserId: string | null;
	action: string;
	entityType: string;
	entityId: string | null;
	before: unknown;
	after: unknown;
	createdAt: string | Date;
};

export type AdminDateRange = {
	from: Date;
	to: Date;
};

export type PageInput = {
	search?: string;
	limit: number;
	offset: number;
};
