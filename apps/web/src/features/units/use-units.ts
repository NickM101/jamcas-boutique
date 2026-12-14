"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { useTRPC } from "@/utils/trpc";

import type { UnitStatus } from "./types";

/**
 * Data hooks for serialized unit inventory. Component tests mock this module,
 * so every hook the unit screens use must live here.
 */

/** Active branches for the branch selector (public query). */
export function useUnitBranches() {
	const trpc = useTRPC();
	return useQuery(trpc.catalogue.listBranches.queryOptions());
}

/** Signed-in account roles; drives whether unit write-offs are offered. */
export function useUnitAccount() {
	const trpc = useTRPC();
	return useQuery(trpc.account.me.queryOptions());
}

/** Serialized units at a branch, filtered by status and a serial/SKU search. */
export function useStaffUnits(filters: {
	branchId: string | null;
	status: UnitStatus | "ALL";
	search: string;
	limit: number;
	offset: number;
}) {
	const trpc = useTRPC();
	return useQuery({
		...trpc.inventory.units.queryOptions({
			branchId: filters.branchId ?? "",
			status: filters.status === "ALL" ? undefined : filters.status,
			search: filters.search.trim() === "" ? undefined : filters.search.trim(),
			limit: filters.limit,
			offset: filters.offset,
		}),
		enabled: Boolean(filters.branchId),
	});
}

/** Write off an in-stock unit; refreshes both unit and stock projections. */
export function useDamageUnit() {
	const trpc = useTRPC();
	const queryClient = useQueryClient();

	return useMutation(
		trpc.admin.units.damage.mutationOptions({
			onSuccess: async () => {
				await Promise.all([
					queryClient.invalidateQueries({ queryKey: trpc.inventory.pathKey() }),
					queryClient.invalidateQueries({
						queryKey: trpc.admin.units.pathKey(),
					}),
				]);
			},
		}),
	);
}
