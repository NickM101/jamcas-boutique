"use client";

import {
	useMutation,
	useQueries,
	useQuery,
	useQueryClient,
} from "@tanstack/react-query";

import { useTRPC } from "@/utils/trpc";

import type { ReturnStatus } from "./types";

/**
 * Returns data hooks. Component tests mock this module, so every hook the
 * returns screens use must live here.
 */

function useInvalidateReturns() {
	const trpc = useTRPC();
	const queryClient = useQueryClient();

	return async function invalidateReturns() {
		await queryClient.invalidateQueries({ queryKey: trpc.returns.pathKey() });
	};
}

/** The signed-in customer's own returns, newest first. */
export function useMyReturns(limit = 50, offset = 0) {
	const trpc = useTRPC();
	return useQuery(trpc.returns.mine.queryOptions({ limit, offset }));
}

/** One return (customer owner or branch staff; the API decides). */
export function useReturnDetail(returnId: string | null) {
	const trpc = useTRPC();
	return useQuery({
		...trpc.returns.get.queryOptions({ returnId: returnId ?? "" }),
		enabled: Boolean(returnId),
	});
}

/**
 * The original sale behind a return, used to show which sold units can be
 * handed back when staff receive the garments.
 */
export function useSaleForReturn(saleId: string | null) {
	const trpc = useTRPC();
	return useQuery({
		...trpc.sales.staffGet.queryOptions({ saleId: saleId ?? "" }),
		enabled: Boolean(saleId),
	});
}

/** Customer or staff request for a completed sale. */
export function useRequestReturn() {
	const trpc = useTRPC();
	const invalidate = useInvalidateReturns();
	return useMutation(
		trpc.returns.request.mutationOptions({ onSuccess: invalidate }),
	);
}

/** Customer cancel (REQUESTED only) and staff cancel share one procedure. */
export function useCancelReturn() {
	const trpc = useTRPC();
	const invalidate = useInvalidateReturns();
	return useMutation(
		trpc.returns.cancel.mutationOptions({ onSuccess: invalidate }),
	);
}

/** Signed-in account roles, used to show only actions the API would allow. */
export function useReturnAccount() {
	const trpc = useTRPC();
	return useQuery(trpc.account.me.queryOptions());
}

/** Active branches for the staff branch filter (public query). */
export function useReturnBranches() {
	const trpc = useTRPC();
	return useQuery(trpc.catalogue.listBranches.queryOptions());
}

/** Staff return list within the caller's branch scope. */
export function useStaffReturns(filters: {
	branchId: string | null;
	status: ReturnStatus | "ALL";
	limit: number;
	offset: number;
}) {
	const trpc = useTRPC();
	return useQuery(
		trpc.returns.list.queryOptions({
			branchId: filters.branchId ?? undefined,
			status: filters.status === "ALL" ? undefined : filters.status,
			limit: filters.limit,
			offset: filters.offset,
		}),
	);
}

export function useApproveReturn() {
	const trpc = useTRPC();
	const invalidate = useInvalidateReturns();
	return useMutation(
		trpc.returns.approve.mutationOptions({ onSuccess: invalidate }),
	);
}

export function useRejectReturn() {
	const trpc = useTRPC();
	const invalidate = useInvalidateReturns();
	return useMutation(
		trpc.returns.reject.mutationOptions({ onSuccess: invalidate }),
	);
}

export function useReceiveReturn() {
	const trpc = useTRPC();
	const invalidate = useInvalidateReturns();
	return useMutation(
		trpc.returns.receive.mutationOptions({ onSuccess: invalidate }),
	);
}

export function useCompleteReturn() {
	const trpc = useTRPC();
	const invalidate = useInvalidateReturns();
	return useMutation(
		trpc.returns.complete.mutationOptions({ onSuccess: invalidate }),
	);
}

/**
 * Quantities already committed to active returns for one sale, per sale item.
 * Rejected and cancelled returns release their quantity, matching the API.
 */
export function useSaleReturnedQuantities(saleId: string | null): {
	returnedBySaleItemId: ReadonlyMap<string, number>;
	isPending: boolean;
} {
	const trpc = useTRPC();
	const mine = useMyReturns();
	const activeReturns = (mine.data ?? []).filter(
		(summary) =>
			summary.saleId === saleId &&
			summary.status !== "REJECTED" &&
			summary.status !== "CANCELLED",
	);
	const details = useQueries({
		queries: activeReturns.map((summary) =>
			trpc.returns.get.queryOptions({ returnId: summary.id }),
		),
	});

	const returnedBySaleItemId = new Map<string, number>();
	for (const detail of details) {
		for (const item of detail.data?.items ?? []) {
			returnedBySaleItemId.set(
				item.saleItemId,
				(returnedBySaleItemId.get(item.saleItemId) ?? 0) + item.quantity,
			);
		}
	}

	return {
		returnedBySaleItemId,
		isPending: mine.isPending || details.some((detail) => detail.isPending),
	};
}
