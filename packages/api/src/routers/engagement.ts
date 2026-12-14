import { z } from "zod";

import { authedProcedure, router } from "../index";
import * as engagement from "../services/engagement";
import { runService } from "./errors";

/**
 * Engagement tracking is opt-out only (E-001). The record endpoint accepts
 * only browsing events and validates entity ids in the service; reservation
 * and sale events are written by their own services.
 */
const eventType = z.enum([
	"PRODUCT_VIEW",
	"PRODUCT_SEARCH",
	"OCCASION_VIEW",
	"CATEGORY_VIEW",
]);

const recordInput = z
	.object({
		eventType,
		productId: z.uuid().optional(),
		categoryId: z.uuid().optional(),
		occasionId: z.uuid().optional(),
		searchTerm: z.string().trim().min(1).max(200).optional(),
	})
	.refine(
		(value) =>
			value.eventType !== "PRODUCT_SEARCH" || Boolean(value.searchTerm),
		"A search term is required",
	);

export const engagementRouter = router({
	/** Record one browsing event for the signed-in customer. */
	record: authedProcedure.input(recordInput).mutation(async ({ ctx, input }) =>
		runService(() =>
			engagement.record(ctx.db, {
				...input,
				userId: ctx.session.user.id,
			}),
		),
	),

	/** Current consent switch (false when the customer has no profile yet). */
	consent: authedProcedure.query(async ({ ctx }) =>
		engagement.getConsent(ctx.db, ctx.session.user.id),
	),

	/** Opt in/out; opting out deletes the customer's existing events. */
	setConsent: authedProcedure
		.input(z.object({ optOut: z.boolean() }))
		.mutation(async ({ ctx, input }) =>
			runService(() =>
				engagement.setConsent(ctx.db, {
					userId: ctx.session.user.id,
					optOut: input.optOut,
				}),
			),
		),

	/** Explainable, in-stock recommendations for the signed-in customer. */
	recommendations: authedProcedure
		.input(
			z
				.object({ limit: z.number().int().min(1).max(20).default(6) })
				.default({ limit: 6 }),
		)
		.query(async ({ ctx, input }) =>
			runService(() =>
				engagement.getRecommendations(ctx.db, {
					userId: ctx.session.user.id,
					limit: input.limit,
				}),
			),
		),
});
