"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { useTRPC } from "@/utils/trpc";

/**
 * Checkout data hooks. Component tests mock this module, so every hook the
 * checkout screens use must live here.
 */

export function useCheckoutBranches() {
	const trpc = useTRPC();
	return useQuery(trpc.catalogue.listBranches.queryOptions());
}

export function useAccountProfile() {
	const trpc = useTRPC();
	return useQuery(trpc.account.me.queryOptions());
}

function useInvalidateSales() {
	const trpc = useTRPC();
	const queryClient = useQueryClient();

	return async function invalidateSales() {
		await queryClient.invalidateQueries({ queryKey: trpc.sales.pathKey() });
	};
}

export function useCreateCheckout() {
	const trpc = useTRPC();
	const invalidateSales = useInvalidateSales();

	return useMutation(
		trpc.sales.checkout.mutationOptions({ onSuccess: invalidateSales }),
	);
}

export function useConfirmOnlinePayment() {
	const trpc = useTRPC();
	const invalidateSales = useInvalidateSales();

	return useMutation(
		trpc.sales.confirmOnlinePayment.mutationOptions({
			onSuccess: invalidateSales,
		}),
	);
}

export function useCancelSale() {
	const trpc = useTRPC();
	const invalidateSales = useInvalidateSales();

	return useMutation(
		trpc.sales.cancel.mutationOptions({ onSuccess: invalidateSales }),
	);
}

/** The signed-in customer's own sales, newest first. */
export function useMySales(limit = 50) {
	const trpc = useTRPC();
	return useQuery(trpc.sales.mine.queryOptions({ limit, offset: 0 }));
}

/**
 * Resolve a sale by its public reference from the customer's own sales.
 *
 * The sales API exposes `get` by sale id; the confirmation route only carries
 * the reference, so the customer's sale list is the authoritative lookup and
 * also enforces ownership server-side.
 */
export function useSaleByReference(reference: string) {
	const trpc = useTRPC();
	return useQuery(
		trpc.sales.mine.queryOptions(
			{ limit: 100, offset: 0 },
			{
				select: (sales) =>
					sales.find((sale) => sale.reference === reference) ?? null,
			},
		),
	);
}
