import { authedProcedure, router } from "../index";
import { getAccountOverview } from "../services/account";

/** Identity, role assignments and profile for the signed-in user. */
export const accountRouter = router({
	me: authedProcedure.query(async ({ ctx }) => {
		const overview = await getAccountOverview(ctx.db, ctx.session.user.id);
		return { user: ctx.session.user, ...overview };
	}),
});
