import { z } from "zod";

import { authedProcedure, router } from "../index";
import * as notificationsService from "../services/notifications";
import { runService } from "./errors";

const listInput = z
	.object({
		limit: z.number().int().min(1).max(100).default(50),
		offset: z.number().int().min(0).default(0),
		unreadOnly: z.boolean().optional(),
	})
	.default({ limit: 50, offset: 0 });

/**
 * In-app notification inbox (N-004). Every procedure is scoped to the
 * signed-in user; there is no staff-wide read or a way to address another
 * user's rows.
 */
export const notifications = router({
	mine: authedProcedure
		.input(listInput)
		.query(async ({ ctx, input }) =>
			notificationsService.listMyNotifications(
				ctx.db,
				ctx.session.user.id,
				input,
			),
		),

	unreadCount: authedProcedure.query(async ({ ctx }) =>
		notificationsService.unreadNotificationCount(ctx.db, ctx.session.user.id),
	),

	markRead: authedProcedure
		.input(z.object({ id: z.uuid() }))
		.mutation(async ({ ctx, input }) =>
			runService(() =>
				notificationsService.markNotificationRead(
					ctx.db,
					ctx.session.user.id,
					input.id,
				),
			),
		),

	markAllRead: authedProcedure.mutation(async ({ ctx }) =>
		notificationsService.markAllNotificationsRead(ctx.db, ctx.session.user.id),
	),
});
