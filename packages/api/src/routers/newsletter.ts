import { z } from "zod";

import { publicProcedure, router } from "../index";
import * as newsletter from "../services/newsletter";
import { runService } from "./errors";

const subscribeInput = z.object({
	email: z.string().trim().max(254).pipe(z.email()),
});

/**
 * Public newsletter signup from the storefront. It only writes a normalised
 * email address; no customer account or session is required.
 */
export const newsletterRouter = router({
	subscribe: publicProcedure
		.input(subscribeInput)
		.mutation(async ({ ctx, input }) =>
			runService(() => newsletter.subscribe(ctx.db, input)),
		),
});
