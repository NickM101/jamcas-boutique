import { z } from "zod";

import { publicProcedure, router } from "../index";
import * as stockNotifications from "../services/stock-notifications";
import { runService } from "./errors";

const requestInput = z.object({
	productId: z.uuid(),
	size: z.string().trim().min(1).max(20),
	phone: z.string().trim().min(7).max(30),
});

/**
 * Public "notify me" signup from the product page. It only writes the phone
 * number for one product size; no account or session is required.
 */
export const stockNotificationsRouter = router({
	request: publicProcedure
		.input(requestInput)
		.mutation(async ({ ctx, input }) =>
			runService(() =>
				stockNotifications.requestStockNotification(ctx.db, input),
			),
		),
});
