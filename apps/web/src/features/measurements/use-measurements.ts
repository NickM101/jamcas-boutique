"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { useTRPC } from "@/utils/trpc";

/**
 * Measurement data hooks. Component tests mock this module, so every hook the
 * measurements screen uses must live here.
 */

/** The signed-in customer's snapshots, newest first. */
export function useMyMeasurements() {
	const trpc = useTRPC();
	return useQuery(trpc.measurements.me.queryOptions());
}

function useInvalidateMeasurements() {
	const trpc = useTRPC();
	const queryClient = useQueryClient();

	return async function invalidateMeasurements() {
		await queryClient.invalidateQueries({
			queryKey: trpc.measurements.pathKey(),
		});
	};
}

export function useCreateMeasurement() {
	const trpc = useTRPC();
	const invalidateMeasurements = useInvalidateMeasurements();

	return useMutation(
		trpc.measurements.create.mutationOptions({
			onSuccess: invalidateMeasurements,
		}),
	);
}

export function useUpdateMeasurement() {
	const trpc = useTRPC();
	const invalidateMeasurements = useInvalidateMeasurements();

	return useMutation(
		trpc.measurements.update.mutationOptions({
			onSuccess: invalidateMeasurements,
		}),
	);
}

export function useRemoveMeasurement() {
	const trpc = useTRPC();
	const invalidateMeasurements = useInvalidateMeasurements();

	return useMutation(
		trpc.measurements.remove.mutationOptions({
			onSuccess: invalidateMeasurements,
		}),
	);
}
