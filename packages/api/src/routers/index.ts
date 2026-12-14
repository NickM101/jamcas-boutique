import { authedProcedure, publicProcedure, router } from "../index";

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
});
export type AppRouter = typeof appRouter;
