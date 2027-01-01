"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { useTRPC } from "@/utils/trpc";

/** Signed-in user's profile details, roles and customer profile. */
export function useAccountOverview() {
	const trpc = useTRPC();
	return useQuery(trpc.account.me.queryOptions());
}

function useInvalidateAccount() {
	const trpc = useTRPC();
	const queryClient = useQueryClient();

	return async function invalidateAccount() {
		await queryClient.invalidateQueries({
			queryKey: trpc.account.pathKey(),
		});
	};
}

/**
 * Update phone / booking name / notes on the customer profile. The display
 * name, email and password are handled by Better Auth (authClient), not here.
 */
export function useUpdateAccountProfile() {
	const trpc = useTRPC();
	const invalidateAccount = useInvalidateAccount();

	return useMutation(
		trpc.account.updateProfile.mutationOptions({
			onSuccess: invalidateAccount,
		}),
	);
}
