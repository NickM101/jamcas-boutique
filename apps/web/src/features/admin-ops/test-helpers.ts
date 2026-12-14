import { vi } from "vitest";

import type { RoleAssignmentView } from "./types";

/** Minimal react-query query result double for hook mocks. */
export function queryStub<T>(data: T) {
	return {
		data,
		isPending: false,
		isFetching: false,
		error: null as unknown,
		refetch: vi.fn(),
	};
}

/** Minimal react-query mutation result double for hook mocks. */
export function mutationStub() {
	return {
		mutate: vi.fn(),
		mutateAsync: vi.fn(),
		reset: vi.fn(),
		error: null as unknown,
		isPending: false,
	};
}

export function accountWith(...roles: RoleAssignmentView[]): {
	roles: RoleAssignmentView[];
	customerProfile: null;
} {
	return { roles, customerProfile: null };
}

export function ownerAccount() {
	return accountWith({ role: "OWNER", branchId: null, branchName: null });
}
