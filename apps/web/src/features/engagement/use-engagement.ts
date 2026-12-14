"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";

import { authClient } from "@/lib/auth-client";
import { useTRPC } from "@/utils/trpc";

/** Browsing events the client may record for a signed-in customer. */
export type EngagementEvent = {
	eventType:
		| "PRODUCT_VIEW"
		| "PRODUCT_SEARCH"
		| "OCCASION_VIEW"
		| "CATEGORY_VIEW";
	productId?: string;
	categoryId?: string;
	occasionId?: string;
	searchTerm?: string;
};

/** The signed-in customer's consent switch; `optOut` true means no tracking. */
export function useEngagementConsent() {
	const trpc = useTRPC();
	return useQuery(trpc.engagement.consent.queryOptions());
}

/** Toggle consent. Opting out also deletes the stored browsing history. */
export function useSetEngagementConsent() {
	const trpc = useTRPC();
	const queryClient = useQueryClient();

	return useMutation(
		trpc.engagement.setConsent.mutationOptions({
			onSuccess: async () => {
				await queryClient.invalidateQueries({
					queryKey: trpc.engagement.pathKey(),
				});
			},
		}),
	);
}

/** Explainable, in-stock recommendations for the signed-in customer. */
export function useRecommendations(limit = 6) {
	const trpc = useTRPC();
	return useQuery(trpc.engagement.recommendations.queryOptions({ limit }));
}

/** Stable identity for an event, used to record once per entity change. */
function eventKey(event: EngagementEvent): string {
	return [
		event.eventType,
		event.productId,
		event.categoryId,
		event.occasionId,
		event.searchTerm?.trim().toLowerCase(),
	]
		.filter(Boolean)
		.join(":");
}

/**
 * Fire-and-forget browsing event for signed-in customers.
 *
 * Guests are never tracked. Errors are swallowed because a lost event must
 * never block or break browsing. The last recorded entity is remembered so
 * re-renders (including inline event objects) do not record duplicates.
 */
export function useTrackEngagementEvent(event: EngagementEvent | null) {
	const trpc = useTRPC();
	const session = authClient.useSession();
	const record = useMutation(trpc.engagement.record.mutationOptions());
	const lastKey = useRef<string | null>(null);
	const signedIn = Boolean(session.data);

	useEffect(() => {
		if (!event || !signedIn) {
			return;
		}
		const key = eventKey(event);
		if (lastKey.current === key) {
			return;
		}
		lastKey.current = key;
		record.mutate(event, { onError: () => undefined });
	}, [event, record, signedIn]);
}
