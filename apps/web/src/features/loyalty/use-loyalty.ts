"use client";

import { useQuery } from "@tanstack/react-query";

import { useTRPC } from "@/utils/trpc";

/** The signed-in customer's balance, active rule and recent ledger entries. */
export function useLoyaltySummary() {
	const trpc = useTRPC();
	return useQuery(trpc.loyalty.me.queryOptions());
}

/** Public programme rates; used where a rule is needed without a customer. */
export function useLoyaltyRules() {
	const trpc = useTRPC();
	return useQuery(trpc.loyalty.rules.queryOptions());
}
