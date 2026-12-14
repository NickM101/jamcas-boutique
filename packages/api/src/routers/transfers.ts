import { z } from "zod";

import {
	branchScopeFor,
	INVENTORY_ROLES,
	requireRole,
	requireRoleAtAnyBranch,
} from "../authz";
import { authedProcedure, router } from "../index";
import * as transfers from "../services/transfers";
import { runService } from "./errors";

const transferIdInput = z.object({ transferId: z.uuid() });

const transferItemInput = z.object({
	variantId: z.uuid(),
	quantity: z.number().int().positive().max(10_000),
	/** SERIALIZED variants: exactly one IN_STOCK unit id per quantity. */
	unitIds: z.array(z.uuid()).max(10_000).optional(),
});

const createTransferInput = z.object({
	fromBranchId: z.uuid(),
	toBranchId: z.uuid(),
	items: z.array(transferItemInput).min(1).max(50),
});

const listTransfersInput = z.object({
	branchId: z.uuid().optional(),
	status: z.enum(["PENDING", "DISPATCHED", "RECEIVED", "CANCELLED"]).optional(),
	limit: z.number().int().min(1).max(100).default(20),
	offset: z.number().int().min(0).default(0),
});

export const transfersRouter = router({
	/** Create a PENDING transfer. Only source-branch staff may request it. */
	create: authedProcedure
		.input(createTransferInput)
		.mutation(async ({ ctx, input }) => {
			const caller = await requireRole(
				ctx.db,
				ctx.session,
				INVENTORY_ROLES,
				input.fromBranchId,
			);
			return runService(() =>
				transfers.createTransfer(ctx.db, {
					...input,
					requestedBy: caller.userId,
				}),
			);
		}),

	/** Dispatch from the source branch; the source branch is checked server-side. */
	dispatch: authedProcedure
		.input(transferIdInput)
		.mutation(async ({ ctx, input }) => {
			const transfer = await runService(() =>
				transfers.getTransfer(ctx.db, input.transferId),
			);
			const caller = await requireRole(
				ctx.db,
				ctx.session,
				INVENTORY_ROLES,
				transfer.fromBranchId,
			);
			return runService(() =>
				transfers.dispatchTransfer(ctx.db, {
					transferId: input.transferId,
					actorUserId: caller.userId,
				}),
			);
		}),

	/** Receive at the destination branch; a second receipt is rejected. */
	receive: authedProcedure
		.input(transferIdInput)
		.mutation(async ({ ctx, input }) => {
			const transfer = await runService(() =>
				transfers.getTransfer(ctx.db, input.transferId),
			);
			const caller = await requireRole(
				ctx.db,
				ctx.session,
				INVENTORY_ROLES,
				transfer.toBranchId,
			);
			return runService(() =>
				transfers.receiveTransfer(ctx.db, {
					transferId: input.transferId,
					actorUserId: caller.userId,
				}),
			);
		}),

	/** Cancel a PENDING/DISPATCHED transfer; dispatched stock returns to source. */
	cancel: authedProcedure
		.input(transferIdInput)
		.mutation(async ({ ctx, input }) => {
			const transfer = await runService(() =>
				transfers.getTransfer(ctx.db, input.transferId),
			);
			const caller = await requireRole(
				ctx.db,
				ctx.session,
				INVENTORY_ROLES,
				transfer.fromBranchId,
			);
			return runService(() =>
				transfers.cancelTransfer(ctx.db, {
					transferId: input.transferId,
					actorUserId: caller.userId,
				}),
			);
		}),

	/** List transfers within the caller's branch scope (OWNER: all branches). */
	list: authedProcedure
		.input(listTransfersInput)
		.query(async ({ ctx, input }) => {
			const caller = input.branchId
				? await requireRole(
						ctx.db,
						ctx.session,
						INVENTORY_ROLES,
						input.branchId,
					)
				: await requireRole(ctx.db, ctx.session, INVENTORY_ROLES);

			return await transfers.listTransfers(ctx.db, {
				...input,
				branchIds: branchScopeFor(caller, INVENTORY_ROLES),
			});
		}),

	get: authedProcedure.input(transferIdInput).query(async ({ ctx, input }) => {
		const transfer = await runService(() =>
			transfers.getTransfer(ctx.db, input.transferId),
		);
		await requireRoleAtAnyBranch(ctx.db, ctx.session, INVENTORY_ROLES, [
			transfer.fromBranchId,
			transfer.toBranchId,
		]);
		return transfer;
	}),
});
