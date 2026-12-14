import { initTRPC, TRPCError } from "@trpc/server";

import type { Context } from "./context";

export const t = initTRPC.context<Context>().create();

export const router = t.router;

/**
 * Default for every new procedure: requires an authenticated session.
 * Prefer this over `publicProcedure` so new endpoints are secure by default.
 * Branch-scoped authorization is layered on top as roles are implemented.
 */
export const authedProcedure = t.procedure.use(({ ctx, next }) => {
	if (!ctx.session) {
		throw new TRPCError({
			code: "UNAUTHORIZED",
			message: "Authentication required",
			cause: "No session",
		});
	}
	return next({
		ctx: {
			...ctx,
			session: ctx.session,
		},
	});
});

/**
 * Explicit exception for endpoints that must be reachable anonymously
 * (health checks, public catalogue browsing). Document why at the call site.
 */
export const publicProcedure = t.procedure;
