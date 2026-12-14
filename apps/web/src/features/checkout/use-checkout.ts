"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { useTRPC } from "@/utils/trpc";

/**
 * Checkout data hooks. Component tests mock this module, so every hook the
 * checkout screens use must live here.
 */

export { useLoyaltySummary } from "@/features/loyalty/use-loyalty";

/**
 * Signed-in customer's redemption preview for a sale total and points amount:
 * value, maximum redeemable points and the first rule the request violates.
 * Only runs when the customer has a balance and the programme has a rule.
 */
export function useRedemptionPreview(
	input: { saleTotalMinor: number; points: number },
	options: { enabled?: boolean } = {},
) {
	const trpc = useTRPC();
	return useQuery({
		...trpc.loyalty.redemptionPreview.queryOptions(input),
		enabled: options.enabled ?? true,
	});
}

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
 * Resolve a sale by its public reference. The API returns the sale only to its
 * owning customer or branch staff, so ownership is enforced server-side.
 */
export function useSaleByReference(reference: string) {
	const trpc = useTRPC();
	return useQuery(trpc.sales.getByReference.queryOptions({ reference }));
}
