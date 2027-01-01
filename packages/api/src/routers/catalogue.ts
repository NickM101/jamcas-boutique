import { z } from "zod";

import { publicProcedure, router } from "../index";
import * as catalogue from "../services/catalogue";
import { runService } from "./errors";

const listProductsInput = z.object({
	occasionSlug: z.string().trim().min(1).max(100).optional(),
	categorySlug: z.string().trim().min(1).max(100).optional(),
	search: z.string().trim().min(1).max(100).optional(),
	branchId: z.uuid().optional(),
	sort: z.enum(catalogue.PRODUCT_SORTS).optional(),
	limit: z.number().int().min(1).max(48).optional(),
});

const getProductInput = z
	.object({
		id: z.uuid().optional(),
		slug: z.string().trim().min(1).max(120).optional(),
		branchId: z.uuid().optional(),
	})
	.refine((input) => Boolean(input.id) !== Boolean(input.slug), {
		message: "Provide exactly one of id or slug",
	});

/**
 * Public catalogue browsing. Only active products and active branches are
 * exposed; no customer or stock-ledger data is reachable here.
 */
export const catalogueRouter = router({
	listProducts: publicProcedure
		.input(listProductsInput)
		.query(async ({ ctx, input }) =>
			runService(() => catalogue.listProducts(ctx.db, input)),
		),

	getProduct: publicProcedure
		.input(getProductInput)
		.query(async ({ ctx, input }) =>
			runService(() => catalogue.getProduct(ctx.db, input)),
		),

	listCategories: publicProcedure.query(async ({ ctx }) =>
		catalogue.listCategories(ctx.db),
	),

	listOccasions: publicProcedure.query(async ({ ctx }) =>
		catalogue.listOccasions(ctx.db),
	),

	listBranches: publicProcedure.query(async ({ ctx }) =>
		catalogue.listActiveBranches(ctx.db),
	),
});
