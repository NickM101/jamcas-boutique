import { authedProcedure, publicProcedure, router } from "../index";
import { accountRouter } from "./account";
import { adminRouter } from "./admin";
import { catalogueRouter } from "./catalogue";
import { engagementRouter } from "./engagement";
import { inventoryRouter } from "./inventory";
import { loyaltyRouter } from "./loyalty";
import { measurementsRouter } from "./measurements";
import { notifications } from "./notifications";
import { reservationsRouter } from "./reservations";
import { returnsRouter } from "./returns";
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
	engagement: engagementRouter,
	inventory: inventoryRouter,
	loyalty: loyaltyRouter,
	measurements: measurementsRouter,
	notifications,
	reservations: reservationsRouter,
	returns: returnsRouter,
	sales: salesRouter,
	transfers: transfersRouter,
	admin: adminRouter,
});
export type AppRouter = typeof appRouter;
