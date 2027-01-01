import { z } from "zod";

import { authedProcedure, router } from "../index";
import * as account from "../services/account";
import { runService } from "./errors";

/**
 * The signed-in customer's editable profile fields. Name, email and password
 * stay with Better Auth (authClient.updateUser / changeEmail / changePassword);
 * phone, booking name and notes live on the customer profile.
 */
const updateProfileInput = z
	.object({
		fullName: z.string().trim().min(2).max(120).nullable().optional(),
		phone: z.string().trim().max(30).nullable().optional(),
		notes: z.string().trim().max(1000).nullable().optional(),
	})
	.refine(
		(value) =>
			value.fullName !== undefined ||
			value.phone !== undefined ||
			value.notes !== undefined,
		"Nothing to update",
	);

/** Identity, role assignments and profile for the signed-in user. */
export const accountRouter = router({
	me: authedProcedure.query(async ({ ctx }) => {
		const overview = await account.getAccountOverview(
			ctx.db,
			ctx.session.user.id,
		);
		return { user: ctx.session.user, ...overview };
	}),

	/** Update the caller's customer profile, creating it on first use. */
	updateProfile: authedProcedure
		.input(updateProfileInput)
		.mutation(async ({ ctx, input }) =>
			runService(() =>
				account.updateCustomerProfile(ctx.db, ctx.session.user.id, input),
			),
		),
});
