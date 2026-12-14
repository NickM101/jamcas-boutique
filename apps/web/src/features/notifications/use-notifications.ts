"use client";

import {
	useInfiniteQuery,
	useMutation,
	useQuery,
	useQueryClient,
} from "@tanstack/react-query";

import { useTRPC, useTRPCClient } from "@/utils/trpc";

/**
 * Notification data hooks. Component tests mock this module, so every hook the
 * bell and inbox use must live here.
 */

/** Page size for the inbox; the API caps a page at 100. */
export const NOTIFICATIONS_PAGE_SIZE = 20;

type MyNotificationsOptions = {
	limit?: number;
	unreadOnly?: boolean;
};

/**
 * The signed-in user's inbox, newest first, paginated with an infinite query so
 * "Load more" appends pages and invalidation refetches all loaded pages. The
 * API pages by offset, so the page param is an offset.
 */
export function useMyNotifications(options: MyNotificationsOptions = {}) {
	const trpc = useTRPC();
	const client = useTRPCClient();
	const limit = options.limit ?? NOTIFICATIONS_PAGE_SIZE;
	const unreadOnly = options.unreadOnly ?? false;

	return useInfiniteQuery({
		queryKey: trpc.notifications.mine.queryKey({
			limit,
			offset: 0,
			unreadOnly,
		}),
		queryFn: ({ pageParam }) =>
			client.notifications.mine.query({
				limit,
				offset: pageParam,
				unreadOnly,
			}),
		initialPageParam: 0,
		getNextPageParam: (lastPage, allPages) =>
			lastPage.length === limit ? allPages.length * limit : undefined,
	});
}

/**
 * Unread badge count. Polls every minute and refetches on window focus so the
 * bell stays fresh without a socket; guests disable the query.
 */
export function useUnreadCount(options: { enabled?: boolean } = {}) {
	const trpc = useTRPC();
	return useQuery(
		trpc.notifications.unreadCount.queryOptions(undefined, {
			enabled: options.enabled ?? true,
			refetchInterval: 60_000,
			refetchOnWindowFocus: true,
		}),
	);
}

function useInvalidateNotifications() {
	const trpc = useTRPC();
	const queryClient = useQueryClient();

	return async function invalidateNotifications() {
		await queryClient.invalidateQueries({
			queryKey: trpc.notifications.pathKey(),
		});
	};
}

/** Mark one notification read; refetches the inbox and the unread count. */
export function useMarkNotificationRead() {
	const trpc = useTRPC();
	const invalidateNotifications = useInvalidateNotifications();

	return useMutation(
		trpc.notifications.markRead.mutationOptions({
			onSuccess: invalidateNotifications,
		}),
	);
}

/** Mark every unread notification read; refetches the inbox and the count. */
export function useMarkAllNotificationsRead() {
	const trpc = useTRPC();
	const invalidateNotifications = useInvalidateNotifications();

	return useMutation(
		trpc.notifications.markAllRead.mutationOptions({
			onSuccess: invalidateNotifications,
		}),
	);
}
