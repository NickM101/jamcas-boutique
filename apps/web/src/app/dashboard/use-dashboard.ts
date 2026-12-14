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
