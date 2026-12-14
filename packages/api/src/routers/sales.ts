import { z } from "zod";

import {
	branchScopeFor,
	hasRoleAtBranch,
	requireRole,
	type StaffRole,
} from "../authz";
import type { Context } from "../context";
import { authedProcedure, router } from "../index";
import { getPaymentProvider } from "../services/payments";
import * as salesService from "../services/sales";
import { runService } from "./errors";

/** POS creation, payment and completion are counter roles (S-003). */
const SALE_WRITE_ROLES = [
	"OWNER",
	"MANAGER",
	"SALES",
] as const satisfies readonly StaffRole[];

/** Every staff role may read sales for a branch it is assigned to. */
const SALE_READ_ROLES = [
	"OWNER",
	"MANAGER",
	"SALES",
	"INVENTORY",
] as const satisfies readonly StaffRole[];

/** Exceeding the branch discount ceiling needs branch management (S-007). */
const DISCOUNT_OVERRIDE_ROLES = [
	"OWNER",
	"MANAGER",
] as const satisfies readonly StaffRole[];

const saleStatus = z.enum([
	"PENDING_PAYMENT",
	"PAID",
	"COMPLETED",
	"CANCELLED",
	"EXPIRED",
]);

const saleChannel = z.enum(["ONLINE", "POS"]);

const paymentMethod = z.enum(["CASH", "MPESA", "CARD"]);

const saleItemInput = z.object({
	variantId: z.uuid(),
	quantity: z.number().int().positive().max(50),
});

const posPaymentInput = z.object({
	method: paymentMethod,
	amountMinor: z.number().int().positive(),
});

const createPosInput = z.object({
	branchId: z.uuid(),
	idempotencyKey: z.string().trim().min(1).max(200),
	items: z.array(saleItemInput).min(1).max(50),
	payments: z.array(posPaymentInput).max(10).default([]),
	customerProfileId: z.uuid().optional(),
	reservationId: z.uuid().optional(),
	discountMinor: z.number().int().min(0).optional(),
	discountReason: z.string().trim().max(500).optional(),
	loyaltyPoints: z.number().int().min(0).optional(),
	notes: z.string().trim().max(1000).optional(),
});

const addPaymentInput = z.object({
	saleId: z.uuid(),
	method: paymentMethod,
	amountMinor: z.number().int().positive(),
	idempotencyKey: z.string().trim().min(1).max(200),
});

const checkoutInput = z.object({
	branchId: z.uuid(),
	items: z.array(saleItemInput).min(1).max(50),
	fullName: z.string().trim().max(200).optional(),
	phone: z.string().trim().max(30).optional(),
	notes: z.string().trim().max(1000).optional(),
	callbackUrl: z.url().optional(),
	loyaltyPoints: z.number().int().min(0).optional(),
});

const confirmPaymentInput = z.object({
	reference: z.string().trim().min(1).max(100),
});

const saleIdInput = z.object({ saleId: z.uuid() });

const cancelInput = z.object({
	saleId: z.uuid(),
	reason: z.string().trim().max(500).optional(),
});

const listInput = z.object({
	branchId: z.uuid().optional(),
	status: saleStatus.optional(),
	channel: saleChannel.optional(),
	limit: z.number().int().min(1).max(100).default(20),
	offset: z.number().int().min(0).default(0),
});

const mineInput = z.object({
	limit: z.number().int().min(1).max(100).default(50),
	offset: z.number().int().min(0).default(0),
});

/** Load a sale and require a staff role at its branch. */
async function requireStaffAtSale(
	ctx: Context,
	saleId: string,
	roles: readonly StaffRole[],
) {
	const detail = await runService(() => salesService.getSale(ctx.db, saleId));
	await requireRole(ctx.db, ctx.session, roles, detail.branch.id);
	return detail;
}

function isCustomerOwner(
	ctx: Context,
	detail: { customerProfile: { userId: string } | null },
) {
	return detail.customerProfile?.userId === ctx.session?.user.id;
}

export const salesRouter = router({
	/** POS sale: staff at the branch, with optional discount approval. */
	createPos: authedProcedure
		.input(createPosInput)
		.mutation(async ({ ctx, input }) => {
			const caller = await requireRole(
				ctx.db,
				ctx.session,
				SALE_WRITE_ROLES,
				input.branchId,
			);
			const canExceedDiscountLimit = hasRoleAtBranch(
				caller,
				DISCOUNT_OVERRIDE_ROLES,
				input.branchId,
			);
			return runService(() =>
				salesService.createPosSale(ctx.db, {
					...input,
					actorUserId: ctx.session.user.id,
					canExceedDiscountLimit,
				}),
			);
		}),

	/** Record another payment (deposit or split payment) on a POS sale. */
	addPosPayment: authedProcedure
		.input(addPaymentInput)
		.mutation(async ({ ctx, input }) => {
			await requireStaffAtSale(ctx, input.saleId, SALE_WRITE_ROLES);
			return runService(() =>
				salesService.addPosPayment(ctx.db, {
					...input,
					actorUserId: ctx.session.user.id,
				}),
			);
		}),

	/** Online checkout for the signed-in customer; holds stock until expiry. */
	checkout: authedProcedure
		.input(checkoutInput)
		.mutation(async ({ ctx, input }) =>
			runService(() =>
				salesService.createOnlineCheckout(ctx.db, {
					...input,
					customerUserId: ctx.session.user.id,
					provider: getPaymentProvider(),
				}),
			),
		),

	/**
	 * Verify and confirm an online payment. The customer owns the sale; in
	 * production the provider is Paystack, locally the mock succeeds.
	 */
	confirmOnlinePayment: authedProcedure
		.input(confirmPaymentInput)
		.mutation(async ({ ctx, input }) => {
			const detail = await runService(() =>
				salesService.getSaleByReference(ctx.db, input.reference),
			);
			if (!isCustomerOwner(ctx, detail)) {
				await requireRole(
					ctx.db,
					ctx.session,
					SALE_READ_ROLES,
					detail.branch.id,
				);
			}
			return runService(() =>
				salesService.confirmOnlinePayment(ctx.db, {
					reference: input.reference,
					provider: getPaymentProvider(),
				}),
			);
		}),

	/** Cancel an unpaid sale: the owning customer or staff at the branch. */
	cancel: authedProcedure
		.input(cancelInput)
		.mutation(async ({ ctx, input }) => {
			const detail = await runService(() =>
				salesService.getSale(ctx.db, input.saleId),
			);
			if (!isCustomerOwner(ctx, detail)) {
				await requireRole(
					ctx.db,
					ctx.session,
					SALE_READ_ROLES,
					detail.branch.id,
				);
			}
			return runService(() =>
				salesService.cancelSale(ctx.db, {
					saleId: input.saleId,
					reason: input.reason,
					actorUserId: ctx.session.user.id,
				}),
			);
		}),

	/** Staff marks a PAID online sale COMPLETED at collection. */
	complete: authedProcedure
		.input(saleIdInput)
		.mutation(async ({ ctx, input }) => {
			await requireStaffAtSale(ctx, input.saleId, SALE_WRITE_ROLES);
			return runService(() =>
				salesService.completeSale(ctx.db, {
					saleId: input.saleId,
					actorUserId: ctx.session.user.id,
				}),
			);
		}),

	/** Staff list within the caller's branch scope (OWNER: all branches). */
	staffList: authedProcedure.input(listInput).query(async ({ ctx, input }) => {
		const caller = input.branchId
			? await requireRole(ctx.db, ctx.session, SALE_READ_ROLES, input.branchId)
			: await requireRole(ctx.db, ctx.session, SALE_READ_ROLES);

		return await salesService.listBranchSales(ctx.db, {
			...input,
			branchIds: branchScopeFor(caller, SALE_READ_ROLES),
		});
	}),

	staffGet: authedProcedure
		.input(saleIdInput)
		.query(async ({ ctx, input }) =>
			requireStaffAtSale(ctx, input.saleId, SALE_READ_ROLES),
		),

	/** Raw provider events for reconciliation, staff-only. */
	paymentEvents: authedProcedure
		.input(saleIdInput)
		.query(async ({ ctx, input }) => {
			await requireStaffAtSale(ctx, input.saleId, SALE_READ_ROLES);
			return await salesService.listPaymentEvents(ctx.db, input.saleId);
		}),

	/** The signed-in customer's own sales. */
	mine: authedProcedure
		.input(mineInput)
		.query(async ({ ctx, input }) =>
			salesService.listCustomerSales(ctx.db, ctx.session.user.id, input),
		),

	/** One sale: its owning customer or staff at its branch. */
	get: authedProcedure.input(saleIdInput).query(async ({ ctx, input }) => {
		const detail = await runService(() =>
			salesService.getSale(ctx.db, input.saleId),
		);
		if (!isCustomerOwner(ctx, detail)) {
			await requireRole(ctx.db, ctx.session, SALE_READ_ROLES, detail.branch.id);
		}
		return detail;
	}),

	/** One sale by its customer-facing reference, same access rules as `get`. */
	getByReference: authedProcedure
		.input(z.object({ reference: z.string().trim().min(1).max(100) }))
		.query(async ({ ctx, input }) => {
			const detail = await runService(() =>
				salesService.getSaleByReference(ctx.db, input.reference),
			);
			if (!isCustomerOwner(ctx, detail)) {
				await requireRole(
					ctx.db,
					ctx.session,
					SALE_READ_ROLES,
					detail.branch.id,
				);
			}
			return detail;
		}),
});
