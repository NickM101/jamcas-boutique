"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { useTRPC } from "@/utils/trpc";

import type { TransferStatus } from "./types";

export function useBranches() {
	const trpc = useTRPC();
	return useQuery(trpc.catalogue.listBranches.queryOptions());
}

/** Catalogue variants with source-branch availability for the create form. */
export function useSourceProducts(branchId: string | null) {
	const trpc = useTRPC();
	return useQuery({
		...trpc.catalogue.listProducts.queryOptions({
			branchId: branchId ?? undefined,
		}),
		enabled: Boolean(branchId),
	});
}

/** In-stock serialized units of one variant at the source branch. */
export function useSourceUnits(
	branchId: string | null,
	variantId: string | null,
) {
	const trpc = useTRPC();
	return useQuery({
		...trpc.inventory.units.queryOptions({
			branchId: branchId ?? "",
			variantId: variantId ?? undefined,
			status: "IN_STOCK",
			limit: 100,
			offset: 0,
		}),
		enabled: Boolean(branchId) && Boolean(variantId),
	});
}

export function useTransfers(status: TransferStatus | "ALL") {
	const trpc = useTRPC();
	return useQuery(
		trpc.transfers.list.queryOptions({
			status: status === "ALL" ? undefined : status,
			limit: 50,
			offset: 0,
		}),
	);
}

function useInvalidateTransfers() {
	const trpc = useTRPC();
	const queryClient = useQueryClient();

	return async function invalidateTransfers() {
		await queryClient.invalidateQueries({ queryKey: trpc.transfers.pathKey() });
	};
}

export function useCreateTransfer() {
	const trpc = useTRPC();
	const invalidateTransfers = useInvalidateTransfers();

	return useMutation(
		trpc.transfers.create.mutationOptions({
			onSuccess: invalidateTransfers,
		}),
	);
}

export function useDispatchTransfer() {
	const trpc = useTRPC();
	const invalidateTransfers = useInvalidateTransfers();

	return useMutation(
		trpc.transfers.dispatch.mutationOptions({
			onSuccess: invalidateTransfers,
		}),
	);
}

export function useReceiveTransfer() {
	const trpc = useTRPC();
	const invalidateTransfers = useInvalidateTransfers();

	return useMutation(
		trpc.transfers.receive.mutationOptions({
			onSuccess: invalidateTransfers,
		}),
	);
}

export function useCancelTransfer() {
	const trpc = useTRPC();
	const invalidateTransfers = useInvalidateTransfers();

	return useMutation(
		trpc.transfers.cancel.mutationOptions({
			onSuccess: invalidateTransfers,
		}),
	);
}
