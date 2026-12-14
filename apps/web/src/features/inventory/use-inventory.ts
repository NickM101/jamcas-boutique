"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { useTRPC } from "@/utils/trpc";

/** Active branches for the staff branch selector (public query). */
export function useBranches() {
	const trpc = useTRPC();
	return useQuery(trpc.catalogue.listBranches.queryOptions());
}

/** Branch stock. Authorization is enforced by the API for `branchId`. */
export function useBranchInventory(branchId: string | null) {
	const trpc = useTRPC();
	return useQuery({
		...trpc.inventory.listByBranch.queryOptions({ branchId: branchId ?? "" }),
		enabled: Boolean(branchId),
	});
}

export function useAdjustStock() {
	const trpc = useTRPC();
	const queryClient = useQueryClient();

	return useMutation(
		trpc.inventory.adjust.mutationOptions({
			onSuccess: async () => {
				await queryClient.invalidateQueries({
					queryKey: trpc.inventory.pathKey(),
				});
			},
		}),
	);
}

export function useReceiveStock() {
	const trpc = useTRPC();
	const queryClient = useQueryClient();

	return useMutation(
		trpc.inventory.receive.mutationOptions({
			onSuccess: async () => {
				await queryClient.invalidateQueries({
					queryKey: trpc.inventory.pathKey(),
				});
			},
		}),
	);
}
