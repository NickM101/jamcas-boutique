"use client";

import { Button } from "@jamcas-boutique/ui/components/button";
import { Input } from "@jamcas-boutique/ui/components/input";
import { Label } from "@jamcas-boutique/ui/components/label";
import { Skeleton } from "@jamcas-boutique/ui/components/skeleton";
import { useState } from "react";

import { Dialog } from "@/app/staff/_components/dialog";
import { StaffErrorState } from "@/app/staff/_components/staff-error-state";
import { getErrorMessage } from "@/app/staff/_lib/errors";

import { hasRole, roleAssignmentLabel } from "./access";
import {
	AdminPageHeader,
	FieldError,
	Pagination,
	SELECT_CLASS,
} from "./admin-ui";
import { type AdminUser, STAFF_ROLES, type StaffRole } from "./types";
import {
	useAdminAccount,
	useAdminBranches,
	useAdminUsers,
	useAssignRole,
	useRemoveRole,
} from "./use-admin-ops";

const PAGE_SIZE = 20;

function AssignRoleDialog({
	user,
	onClose,
}: {
	user: AdminUser;
	onClose: () => void;
}) {
	const branches = useAdminBranches();
	const assignRole = useAssignRole();
	const [role, setRole] = useState<StaffRole>("SALES");
	const [branchId, setBranchId] = useState(() => branches.data?.[0]?.id ?? "");

	const branchRequired = role !== "OWNER" && branchId === "";

	function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
		event.preventDefault();
		if (branchRequired || assignRole.isPending) {
			return;
		}
		assignRole.mutate(
			{
				userId: user.id,
				role,
				branchId: branchId === "" ? null : branchId,
			},
			{ onSuccess: onClose },
		);
	}

	return (
		<Dialog
			open
			title={`Assign role to ${user.name}`}
			description="Roles are scoped to a branch. Only an OWNER role may be assigned without a branch."
			onClose={onClose}
			closeDisabled={assignRole.isPending}
		>
			<form
				onSubmit={handleSubmit}
				className="space-y-3"
				aria-label="Assign role form"
			>
				<div className="space-y-1">
					<Label htmlFor="assign-role">Role</Label>
					<select
						id="assign-role"
						value={role}
						onChange={(event) => setRole(event.target.value as StaffRole)}
						className={SELECT_CLASS}
						disabled={assignRole.isPending}
					>
						{STAFF_ROLES.map((option) => (
							<option key={option} value={option}>
								{option}
							</option>
						))}
					</select>
				</div>

				<div className="space-y-1">
					<Label htmlFor="assign-branch">Branch</Label>
					<select
						id="assign-branch"
						value={branchId}
						onChange={(event) => setBranchId(event.target.value)}
						className={SELECT_CLASS}
						disabled={assignRole.isPending || branches.isPending}
					>
						<option value="">All branches (owner only)</option>
						{(branches.data ?? []).map((branch) => (
							<option key={branch.id} value={branch.id}>
								{branch.name}
							</option>
						))}
					</select>
					{branchRequired ? (
						<FieldError message="Choose a branch for this role." />
					) : null}
				</div>

				{assignRole.error ? (
					<p
						role="alert"
						className="border-destructive/40 bg-destructive/5 text-destructive border p-3 text-sm"
					>
						{getErrorMessage(assignRole.error)}
					</p>
				) : null}

				<div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
					<Button
						type="button"
						variant="outline"
						className="min-h-11"
						onClick={onClose}
						disabled={assignRole.isPending}
					>
						Cancel
					</Button>
					<Button
						type="submit"
						className="min-h-11"
						disabled={branchRequired || assignRole.isPending}
					>
						{assignRole.isPending ? "Assigning…" : "Assign role"}
					</Button>
				</div>
			</form>
		</Dialog>
	);
}

/** Paginated staff accounts with OWNER-only role management (A-006). */
export function UsersScreen() {
	const account = useAdminAccount();
	const isOwner = hasRole(account.data?.roles ?? [], "OWNER");
	const [searchInput, setSearchInput] = useState("");
	const [search, setSearch] = useState("");
	const [offset, setOffset] = useState(0);
	const [assigningTo, setAssigningTo] = useState<AdminUser | null>(null);

	const users = useAdminUsers({
		search: search === "" ? undefined : search,
		limit: PAGE_SIZE,
		offset,
	});
	const removeRole = useRemoveRole();

	function handleSearch(event: React.FormEvent<HTMLFormElement>) {
		event.preventDefault();
		setSearch(searchInput.trim());
		setOffset(0);
	}

	return (
		<div className="space-y-6">
			<AdminPageHeader
				title="Users"
				description="Staff accounts and their role assignments. Roles are granted per branch; only owners may hold a role across all branches."
			/>

			<form onSubmit={handleSearch} className="flex flex-wrap items-end gap-2">
				<div className="w-full space-y-1 sm:max-w-xs">
					<Label htmlFor="user-search">Search users</Label>
					<Input
						id="user-search"
						value={searchInput}
						onChange={(event) => setSearchInput(event.target.value)}
						placeholder="Name or email"
					/>
				</div>
				<Button type="submit" variant="outline" className="min-h-11">
					Search
				</Button>
			</form>

			{removeRole.error ? (
				<p
					role="alert"
					className="border-destructive/40 bg-destructive/5 text-destructive border p-3 text-sm"
				>
					{getErrorMessage(removeRole.error)}
				</p>
			) : null}

			{users.isPending ? (
				<div className="space-y-2">
					<Skeleton className="h-24 w-full" />
					<Skeleton className="h-24 w-full" />
				</div>
			) : users.error ? (
				<StaffErrorState
					error={users.error}
					title="Could not load users"
					onRetry={() => users.refetch()}
				/>
			) : users.data.items.length === 0 ? (
				<p className="text-muted-foreground text-sm">No users found.</p>
			) : (
				<>
					<ul className="space-y-3">
						{users.data.items.map((user) => (
							<li
								key={user.id}
								aria-label={user.name}
								className="space-y-2 border p-3"
							>
								<div className="flex flex-wrap items-start justify-between gap-2">
									<div>
										<p className="font-medium">{user.name}</p>
										<p className="text-muted-foreground text-sm">
											{user.email}
										</p>
									</div>
									{isOwner ? (
										<Button
											type="button"
											variant="outline"
											className="min-h-11"
											onClick={() => setAssigningTo(user)}
										>
											Assign role
										</Button>
									) : null}
								</div>

								{user.roles.length === 0 ? (
									<p className="text-muted-foreground text-xs">
										No staff role.
									</p>
								) : (
									<ul className="flex flex-wrap gap-2">
										{user.roles.map((assignment) => (
											<li
												key={assignment.id}
												className="flex items-center gap-2 border px-2 py-1 text-xs"
											>
												<span>{roleAssignmentLabel(assignment)}</span>
												{isOwner ? (
													<button
														type="button"
														className="text-destructive underline-offset-4 hover:underline"
														aria-label={`Remove ${assignment.role} role from ${user.name}`}
														disabled={removeRole.isPending}
														onClick={() =>
															removeRole.mutate({
																userRoleId: assignment.id,
															})
														}
													>
														Remove
													</button>
												) : null}
											</li>
										))}
									</ul>
								)}
							</li>
						))}
					</ul>

					<Pagination
						total={users.data.total}
						limit={PAGE_SIZE}
						offset={offset}
						onOffsetChange={setOffset}
						isFetching={users.isFetching}
					/>
				</>
			)}

			{assigningTo ? (
				<AssignRoleDialog
					user={assigningTo}
					onClose={() => setAssigningTo(null)}
				/>
			) : null}
		</div>
	);
}
