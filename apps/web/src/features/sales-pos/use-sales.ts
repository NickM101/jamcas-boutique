"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { useTRPC } from "@/utils/trpc";

import type { SaleStatus } from "./types";

export { useLoyaltyRules } from "@/features/loyalty/use-loyalty";

/** Active branches for the staff branch selector (public query). */
export function useBranches() {
	const trpc = useTRPC();
	return useQuery(trpc.catalogue.listBranches.queryOptions());
}

/**
 * Catalogue search with per-variant availability at the selected branch.
 * Queries only once the search term is long enough to be useful.
 */
export function usePosProducts(branchId: string | null, search: string) {
	const trpc = useTRPC();
	const term = search.trim();

	return useQuery({
		...trpc.catalogue.listProducts.queryOptions({
			branchId: branchId ?? undefined,
			search: term.length >= 2 ? term : undefined,
		}),
		enabled: Boolean(branchId) && term.length >= 2,
	});
}

/**
 * Full active catalogue for the branch. Used only to resolve prices for
 * reservation items, which carry a variant id but no price.
 */
export function useBranchCatalogue(branchId: string | null, enabled: boolean) {
	const trpc = useTRPC();
	return useQuery({
		...trpc.catalogue.listProducts.queryOptions({
			branchId: branchId ?? undefined,
		}),
		enabled: Boolean(branchId) && enabled,
	});
}

/**
 * Staff customer lookup by phone for attaching a loyalty profile to a sale.
 * Only runs once a phone number has been submitted.
 */
export function useLoyaltyLookup(phone: string) {
	const trpc = useTRPC();
	const trimmed = phone.trim();

	return useQuery({
		...trpc.loyalty.staffLookup.queryOptions({ phone: trimmed }),
		enabled: trimmed.length > 0,
	});
}

/** Staff detail of the reservation being converted into a sale. */
export function useReservationPrefill(reservationId: string | null) {
	const trpc = useTRPC();
	return useQuery({
		...trpc.reservations.staffGet.queryOptions({
			reservationId: reservationId ?? "",
		}),
		enabled: Boolean(reservationId),
	});
}

/** Recent sales for the branch, filtered by status. */
export function usePosSales(
	branchId: string | null,
	status: SaleStatus | "ALL",
) {
	const trpc = useTRPC();
	return useQuery(
		trpc.sales.staffList.queryOptions({
			branchId: branchId ?? undefined,
			status: status === "ALL" ? undefined : status,
			limit: 50,
			offset: 0,
		}),
	);
}

/** One sale with items, payments and status history. */
export function useSaleDetail(saleId: string | null) {
	const trpc = useTRPC();
	return useQuery({
		...trpc.sales.staffGet.queryOptions({ saleId: saleId ?? "" }),
		enabled: Boolean(saleId),
	});
}

/** Sales change stock, so the catalogue availability is refreshed too. */
function useInvalidateSales() {
	const trpc = useTRPC();
	const queryClient = useQueryClient();

	return async function invalidateSales() {
		await Promise.all([
			queryClient.invalidateQueries({ queryKey: trpc.sales.pathKey() }),
			queryClient.invalidateQueries({ queryKey: trpc.catalogue.pathKey() }),
			queryClient.invalidateQueries({ queryKey: trpc.inventory.pathKey() }),
		]);
	};
}

export function useCreatePosSale() {
	const trpc = useTRPC();
	const invalidateSales = useInvalidateSales();

	return useMutation(
		trpc.sales.createPos.mutationOptions({ onSuccess: invalidateSales }),
	);
}

export function useAddPosPayment() {
	const trpc = useTRPC();
	const invalidateSales = useInvalidateSales();

	return useMutation(
		trpc.sales.addPosPayment.mutationOptions({ onSuccess: invalidateSales }),
	);
}

export function useCancelSale() {
	const trpc = useTRPC();
	const invalidateSales = useInvalidateSales();

	return useMutation(
		trpc.sales.cancel.mutationOptions({ onSuccess: invalidateSales }),
	);
}
