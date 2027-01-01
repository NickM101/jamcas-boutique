"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { useTRPC } from "@/utils/trpc";

/** Public fitting availability for one branch and calendar date. */
export function useAvailability(branchId: string, date: string) {
	const trpc = useTRPC();
	return useQuery({
		...trpc.reservations.availability.queryOptions({ branchId, date }),
		enabled: Boolean(branchId && date),
	});
}

/** The signed-in customer's own reservations. Pass `enabled=false` while signed out. */
export function useMyReservations(enabled = true) {
	const trpc = useTRPC();
	return useQuery({
		...trpc.reservations.mine.queryOptions({ limit: 50, offset: 0 }),
		enabled,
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

export function useCreateReservation() {
	const trpc = useTRPC();
	const invalidateReservations = useInvalidateReservations();

	return useMutation(
		trpc.reservations.create.mutationOptions({
			onSuccess: invalidateReservations,
		}),
	);
}

/** Confirm the priority fitting fee after the provider charge. */
export function useConfirmPriorityPayment() {
	const trpc = useTRPC();
	const invalidateReservations = useInvalidateReservations();

	return useMutation(
		trpc.reservations.confirmPriorityPayment.mutationOptions({
			onSuccess: invalidateReservations,
		}),
	);
}

export function useCancelReservation() {
	const trpc = useTRPC();
	const invalidateReservations = useInvalidateReservations();

	return useMutation(
		trpc.reservations.cancel.mutationOptions({
			onSuccess: invalidateReservations,
		}),
	);
}
