"use client";

import { useQuery } from "@tanstack/react-query";

import { useTRPC } from "@/utils/trpc";

/** Data hooks for the signed-in dashboard; mocked in component tests. */
export function useAccountOverview() {
	const trpc = useTRPC();
	return useQuery(trpc.account.me.queryOptions());
}

export function useDashboardReservations() {
	const trpc = useTRPC();
	return useQuery(trpc.reservations.mine.queryOptions({ limit: 5, offset: 0 }));
}

/** The signed-in customer's loyalty balance for the dashboard summary card. */
export function useDashboardLoyalty() {
	const trpc = useTRPC();
	return useQuery(trpc.loyalty.me.queryOptions());
}

/** Explainable, in-stock recommendations for the dashboard card. */
export function useDashboardRecommendations() {
	const trpc = useTRPC();
	return useQuery(trpc.engagement.recommendations.queryOptions({ limit: 4 }));
}
