import { z } from "zod";

import { branchScopeFor, requireRole, type StaffRole } from "../authz";
import type { Context } from "../context";
import { authedProcedure, router } from "../index";
import * as returnsService from "../services/returns";
import * as salesService from "../services/sales";
import { runService } from "./errors";

/** Counter roles may read and process returns at their branch (S-004). */
const RETURN_PROCESS_ROLES = [
	"OWNER",
	"MANAGER",
	"SALES",
] as const satisfies readonly StaffRole[];

/** Approval is a management decision. */
const RETURN_APPROVE_ROLES = [
	"OWNER",
	"MANAGER",
] as const satisfies readonly StaffRole[];

const returnStatus = z.enum([
	"REQUESTED",
	"APPROVED",
	"REJECTED",
	"RECEIVED",
	"COMPLETED",
	"CANCELLED",
]);

const returnItemCondition = z.enum(["SELLABLE", "DAMAGED"]);

const returnItemInput = z.object({
	saleItemId: z.uuid(),
	quantity: z.number().int().positive().max(1_000),
	condition: returnItemCondition,
	restock: z.boolean().default(true),
});

const createInput = z.object({
	saleId: z.uuid(),
	items: z.array(returnItemInput).min(1).max(50),
	reason: z.string().trim().min(1).max(500),
	notes: z.string().trim().max(1_000).optional(),
});

const returnIdInput = z.object({ returnId: z.uuid() });

const receiveInput = z.object({
	returnId: z.uuid(),
	/** Optional explicit serialized units per return item. */
	items: z
		.array(
			z.object({
				returnItemId: z.uuid(),
				unitIds: z.array(z.uuid()).min(1).max(1_000),
			}),
		)
		.max(50)
		.optional(),
});

const rejectInput = z.object({
	returnId: z.uuid(),
	reason: z.string().trim().min(1).max(500),
});

const cancelInput = z.object({
	returnId: z.uuid(),
	reason: z.string().trim().max(500).optional(),
});

const listInput = z.object({
	branchId: z.uuid().optional(),
	status: returnStatus.optional(),
	saleId: z.uuid().optional(),
	limit: z.number().int().min(1).max(100).default(20),
	offset: z.number().int().min(0).default(0),
});

const mineInput = z.object({
	limit: z.number().int().min(1).max(100).default(50),
	offset: z.number().int().min(0).default(0),
});

function isCustomerOwner(
	ctx: Context,
	detail: { customerProfile: { userId: string } | null },
) {
	return detail.customerProfile?.userId === ctx.session?.user.id;
}

/** Load a return and require a staff role at its branch. */
async function requireStaffAtReturn(
	ctx: Context,
	returnId: string,
	roles: readonly StaffRole[],
) {
	const detail = await runService(() =>
		returnsService.getReturn(ctx.db, returnId),
	);
	await requireRole(ctx.db, ctx.session, roles, detail.branch.id);
	return detail;
}

export const returnsRouter = router({
	/**
	 * Request a return for a completed sale: the owning customer, or staff at
	 * the sale's branch. The sale row is locked in the service, so concurrent
	 * requests cannot exceed the sold quantity.
	 */
	request: authedProcedure
		.input(createInput)
		.mutation(async ({ ctx, input }) => {
			const sale = await runService(() =>
				salesService.getSale(ctx.db, input.saleId),
			);
			if (sale.customerProfile?.userId !== ctx.session.user.id) {
				await requireRole(
					ctx.db,
					ctx.session,
					RETURN_PROCESS_ROLES,
					sale.branch.id,
				);
			}
			return runService(() =>
				returnsService.createReturn(ctx.db, {
					...input,
					actorUserId: ctx.session.user.id,
				}),
			);
		}),

	/** Staff list within the caller's branch scope (OWNER: all branches). */
	list: authedProcedure.input(listInput).query(async ({ ctx, input }) => {
		const caller = input.branchId
			? await requireRole(
					ctx.db,
					ctx.session,
					RETURN_PROCESS_ROLES,
					input.branchId,
				)
			: await requireRole(ctx.db, ctx.session, RETURN_PROCESS_ROLES);

		return await returnsService.listBranchReturns(ctx.db, {
			...input,
			branchIds: branchScopeFor(caller, RETURN_PROCESS_ROLES),
		});
	}),

	/** The signed-in customer's own returns. */
	mine: authedProcedure
		.input(mineInput)
		.query(async ({ ctx, input }) =>
			returnsService.listMyReturns(ctx.db, ctx.session.user.id, input),
		),

	/** One return: its owning customer or staff at its branch. */
	get: authedProcedure.input(returnIdInput).query(async ({ ctx, input }) => {
		const detail = await runService(() =>
			returnsService.getReturn(ctx.db, input.returnId),
		);
		if (!isCustomerOwner(ctx, detail)) {
			await requireRole(
				ctx.db,
				ctx.session,
				RETURN_PROCESS_ROLES,
				detail.branch.id,
			);
		}
		return detail;
	}),

	/** OWNER/MANAGER approve a requested return. */
	approve: authedProcedure
		.input(returnIdInput)
		.mutation(async ({ ctx, input }) => {
			await requireStaffAtReturn(ctx, input.returnId, RETURN_APPROVE_ROLES);
			return runService(() =>
				returnsService.approveReturn(ctx.db, {
					returnId: input.returnId,
					actorUserId: ctx.session.user.id,
				}),
			);
		}),

	/** OWNER/MANAGER reject a requested return; a reason is required. */
	reject: authedProcedure
		.input(rejectInput)
		.mutation(async ({ ctx, input }) => {
			await requireStaffAtReturn(ctx, input.returnId, RETURN_APPROVE_ROLES);
			return runService(() =>
				returnsService.rejectReturn(ctx.db, {
					returnId: input.returnId,
					actorUserId: ctx.session.user.id,
					reason: input.reason,
				}),
			);
		}),

	/** Counter staff receive the garments and restock sellable items. */
	receive: authedProcedure
		.input(receiveInput)
		.mutation(async ({ ctx, input }) => {
			await requireStaffAtReturn(ctx, input.returnId, RETURN_PROCESS_ROLES);
			return runService(() =>
				returnsService.receiveReturn(ctx.db, {
					returnId: input.returnId,
					actorUserId: ctx.session.user.id,
					items: input.items,
				}),
			);
		}),

	/** Counter staff complete the return and record the refunds. */
	complete: authedProcedure
		.input(returnIdInput)
		.mutation(async ({ ctx, input }) => {
			await requireStaffAtReturn(ctx, input.returnId, RETURN_PROCESS_ROLES);
			return runService(() =>
				returnsService.completeReturn(ctx.db, {
					returnId: input.returnId,
					actorUserId: ctx.session.user.id,
				}),
			);
		}),

	/**
	 * Cancel a return: the requesting customer may cancel a REQUESTED one;
	 * staff at the branch may cancel before completion.
	 */
	cancel: authedProcedure
		.input(cancelInput)
		.mutation(async ({ ctx, input }) => {
			const detail = await runService(() =>
				returnsService.getReturn(ctx.db, input.returnId),
			);
			const byCustomer = isCustomerOwner(ctx, detail);
			if (!byCustomer) {
				await requireRole(
					ctx.db,
					ctx.session,
					RETURN_PROCESS_ROLES,
					detail.branch.id,
				);
			}
			return runService(() =>
				returnsService.cancelReturn(ctx.db, {
					returnId: input.returnId,
					actorUserId: ctx.session.user.id,
					reason: input.reason,
					byCustomer,
				}),
			);
		}),
});
