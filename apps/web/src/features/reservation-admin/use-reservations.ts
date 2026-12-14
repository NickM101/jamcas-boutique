"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { useTRPC } from "@/utils/trpc";

import type { ReservationStatus } from "./types";

/** Active branches for the staff branch selector (public query). */
export function useBranches() {
	const trpc = useTRPC();
	return useQuery(trpc.catalogue.listBranches.queryOptions());
}

/**
 * Staff reservation list. Branch scope and status are filtered by the API;
 * the API also decides which branches the caller may read.
 */
export function useReservations(filters: {
	branchId: string | null;
	status: ReservationStatus | "ALL";
}) {
	const trpc = useTRPC();
	return useQuery(
		trpc.reservations.staffList.queryOptions({
			branchId: filters.branchId ?? undefined,
			status: filters.status === "ALL" ? undefined : filters.status,
			limit: 100,
			offset: 0,
		}),
	);
}

/** Reservation detail with the append-only status history. */
export function useReservationDetail(reservationId: string | null) {
	const trpc = useTRPC();
	return useQuery({
		...trpc.reservations.staffGet.queryOptions({
			reservationId: reservationId ?? "",
		}),
		enabled: Boolean(reservationId),
	});
}

function useInvalidateReservations() {
	const trpc = useTRPC();
	const queryClient = useQueryClient();

	return async function invalidateReservations() {
		await queryClient.invalidateQueries({
			queryKey: trpc.reservations.pathKey(),
		});
	};
}

export function useMarkReady() {
	const trpc = useTRPC();
	const invalidate = useInvalidateReservations();

	return useMutation(
		trpc.reservations.markReady.mutationOptions({ onSuccess: invalidate }),
	);
}

export function useCompleteReservation() {
	const trpc = useTRPC();
	const invalidate = useInvalidateReservations();

	return useMutation(
		trpc.reservations.complete.mutationOptions({ onSuccess: invalidate }),
	);
}

export function useMarkNoShow() {
	const trpc = useTRPC();
	const invalidate = useInvalidateReservations();

	return useMutation(
		trpc.reservations.noShow.mutationOptions({ onSuccess: invalidate }),
	);
}

export function useOverrideStatus() {
	const trpc = useTRPC();
	const invalidate = useInvalidateReservations();

	return useMutation(
		trpc.reservations.override.mutationOptions({ onSuccess: invalidate }),
	);
}
