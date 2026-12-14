import { z } from "zod";

import { INVENTORY_ROLES, requireRole } from "../authz";
import { authedProcedure, publicProcedure, router } from "../index";
import * as inventory from "../services/inventory";
import { runService } from "./errors";

const branchInput = z.object({ branchId: z.uuid() });

const adjustInput = z.object({
	variantId: z.uuid(),
	branchId: z.uuid(),
	quantityDelta: z
		.number()
		.int()
		.min(-1_000_000)
		.max(1_000_000)
		.refine((value) => value !== 0, {
			message: "Adjustment quantity must be non-zero",
		}),
	reasonCode: z.string().trim().min(1).max(100),
	note: z.string().trim().max(500).optional(),
});

const receiveInput = z.object({
	variantId: z.uuid(),
	branchId: z.uuid(),
	quantity: z.number().int().positive().max(1_000_000),
	reference: z.string().trim().min(1).max(120),
	note: z.string().trim().max(500).optional(),
});

export const inventoryRouter = router({
	/**
	 * Branch stock for staff. The branch comes from the client, so it is
	 * checked against the caller's `user_roles` before any data is returned.
	 */
	listByBranch: authedProcedure
		.input(branchInput)
		.query(async ({ ctx, input }) => {
			await requireRole(ctx.db, ctx.session, INVENTORY_ROLES, input.branchId);
			return await inventory.listBranchInventory(ctx.db, input.branchId);
		}),

	adjust: authedProcedure
		.input(adjustInput)
		.mutation(async ({ ctx, input }) => {
			const caller = await requireRole(
				ctx.db,
				ctx.session,
				INVENTORY_ROLES,
				input.branchId,
			);
			return runService(() =>
				inventory.adjustStock(ctx.db, {
					...input,
					actorUserId: caller.userId,
				}),
			);
		}),

	receive: authedProcedure
		.input(receiveInput)
		.mutation(async ({ ctx, input }) => {
			const caller = await requireRole(
				ctx.db,
				ctx.session,
				INVENTORY_ROLES,
				input.branchId,
			);
			return runService(() =>
				inventory.receiveStock(ctx.db, {
					...input,
					actorUserId: caller.userId,
				}),
			);
		}),

	/** Public availability (on hand minus reserved) for one variant/branch. */
	availability: publicProcedure
		.input(z.object({ variantId: z.uuid(), branchId: z.uuid() }))
		.query(async ({ ctx, input }) =>
			runService(() =>
				inventory.getAvailability(ctx.db, input.variantId, input.branchId),
			),
		),
});
