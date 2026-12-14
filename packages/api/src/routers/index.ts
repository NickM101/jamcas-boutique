import { authedProcedure, publicProcedure, router } from "../index";
import { accountRouter } from "./account";
import { catalogueRouter } from "./catalogue";
import { inventoryRouter } from "./inventory";
import { reservationsRouter } from "./reservations";
import { salesRouter } from "./sales";
import { transfersRouter } from "./transfers";

export const appRouter = router({
	// Public: unauthenticated health check used by the API status widget.
	healthCheck: publicProcedure.query(() => {
		return "OK";
	}),
	privateData: authedProcedure.query(({ ctx }) => {
		return {
			message: "This is private",
			user: ctx.session.user,
		};
	}),
	catalogue: catalogueRouter,
	account: accountRouter,
	inventory: inventoryRouter,
	reservations: reservationsRouter,
	sales: salesRouter,
	transfers: transfersRouter,
});
export type AppRouter = typeof appRouter;
