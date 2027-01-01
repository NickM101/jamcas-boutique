"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { useTRPC } from "@/utils/trpc";

import type { AdminDateRange, PageInput } from "./types";

/** Data hooks for the admin screens; mocked in component tests. */

/** Signed-in account roles; drives role-aware admin navigation and actions. */
export function useAdminAccount() {
	const trpc = useTRPC();
	return useQuery(trpc.account.me.queryOptions());
}

export function useAdminBranches() {
	const trpc = useTRPC();
	return useQuery(trpc.admin.branches.list.queryOptions());
}

export function useBranchSettings(branchId: string | null) {
	const trpc = useTRPC();
	return useQuery({
		...trpc.admin.branches.getSettings.queryOptions({
			branchId: branchId ?? "",
		}),
		enabled: Boolean(branchId),
	});
}

export function useCreateBranch() {
	const trpc = useTRPC();
	const queryClient = useQueryClient();

	return useMutation(
		trpc.admin.branches.create.mutationOptions({
			onSuccess: async () => {
				await queryClient.invalidateQueries({
					queryKey: trpc.admin.branches.pathKey(),
				});
			},
		}),
	);
}

export function useUpdateBranch() {
	const trpc = useTRPC();
	const queryClient = useQueryClient();

	return useMutation(
		trpc.admin.branches.update.mutationOptions({
			onSuccess: async () => {
				await queryClient.invalidateQueries({
					queryKey: trpc.admin.branches.pathKey(),
				});
			},
		}),
	);
}

export function useUpdateBranchSettings() {
	const trpc = useTRPC();
	const queryClient = useQueryClient();

	return useMutation(
		trpc.admin.branches.updateSettings.mutationOptions({
			onSuccess: async () => {
				await queryClient.invalidateQueries({
					queryKey: trpc.admin.branches.pathKey(),
				});
			},
		}),
	);
}

export function useLoyaltyRules() {
	const trpc = useTRPC();
	return useQuery(trpc.admin.loyalty.list.queryOptions());
}

export function useCreateLoyaltyRule() {
	const trpc = useTRPC();
	const queryClient = useQueryClient();

	return useMutation(
		trpc.admin.loyalty.create.mutationOptions({
			onSuccess: async () => {
				await queryClient.invalidateQueries({
					queryKey: trpc.admin.loyalty.pathKey(),
				});
			},
		}),
	);
}

export function useAdminUsers(input: PageInput) {
	const trpc = useTRPC();
	return useQuery(trpc.admin.users.list.queryOptions(input));
}

export function useAssignRole() {
	const trpc = useTRPC();
	const queryClient = useQueryClient();

	return useMutation(
		trpc.admin.users.assignRole.mutationOptions({
			onSuccess: async () => {
				await queryClient.invalidateQueries({
					queryKey: trpc.admin.users.pathKey(),
				});
			},
		}),
	);
}

export function useRemoveRole() {
	const trpc = useTRPC();
	const queryClient = useQueryClient();

	return useMutation(
		trpc.admin.users.removeRole.mutationOptions({
			onSuccess: async () => {
				await queryClient.invalidateQueries({
					queryKey: trpc.admin.users.pathKey(),
				});
			},
		}),
	);
}

export function useAdminCustomers(input: PageInput) {
	const trpc = useTRPC();
	return useQuery(trpc.admin.customers.list.queryOptions(input));
}

export function useAdminCustomer(customerProfileId: string | null) {
	const trpc = useTRPC();
	return useQuery({
		...trpc.admin.customers.get.queryOptions({
			customerProfileId: customerProfileId ?? "",
		}),
		enabled: Boolean(customerProfileId),
	});
}

/** "Notify me" requests for out-of-stock sizes (OWNER/MANAGER). */
export function useStockNotificationRequests(input: PageInput) {
	const trpc = useTRPC();
	return useQuery(trpc.admin.stockNotifications.list.queryOptions(input));
}

/** Report hooks run only for a valid date range. */
export function useSalesSummary(
	range: AdminDateRange | null,
	branchId?: string,
) {
	const trpc = useTRPC();
	return useQuery({
		...trpc.admin.reports.salesSummary.queryOptions({
			from: range?.from ?? new Date(0),
			to: range?.to ?? new Date(0),
			branchId: branchId || undefined,
		}),
		enabled: range !== null,
	});
}

export function useTopProducts(
	range: AdminDateRange | null,
	branchId?: string,
) {
	const trpc = useTRPC();
	return useQuery({
		...trpc.admin.reports.topProducts.queryOptions({
			from: range?.from ?? new Date(0),
			to: range?.to ?? new Date(0),
			branchId: branchId || undefined,
			limit: 10,
		}),
		enabled: range !== null,
	});
}

export function useOutstandingSales(branchId?: string) {
	const trpc = useTRPC();
	return useQuery(
		trpc.admin.reports.outstanding.queryOptions({
			branchId: branchId || undefined,
		}),
	);
}

export function useReservationsByStatus(
	range: AdminDateRange | null,
	branchId?: string,
) {
	const trpc = useTRPC();
	return useQuery({
		...trpc.admin.reports.reservationsByStatus.queryOptions({
			from: range?.from ?? new Date(0),
			to: range?.to ?? new Date(0),
			branchId: branchId || undefined,
		}),
		enabled: range !== null,
	});
}

export function useAuditLogs(input: {
	entityType?: string;
	limit: number;
	offset: number;
}) {
	const trpc = useTRPC();
	return useQuery(trpc.admin.audit.list.queryOptions(input));
}
