"use client";

import { Button } from "@jamcas-boutique/ui/components/button";
import { Input } from "@jamcas-boutique/ui/components/input";
import { Label } from "@jamcas-boutique/ui/components/label";
import { Skeleton } from "@jamcas-boutique/ui/components/skeleton";
import { useState } from "react";

import { Dialog } from "@/app/staff/_components/dialog";
import { StaffErrorState } from "@/app/staff/_components/staff-error-state";
import { getErrorMessage } from "@/app/staff/_lib/errors";

import { hasRole } from "./access";
import { AdminPageHeader, FieldError } from "./admin-ui";
import { BranchSettingsForm } from "./branch-settings-form";
import type { AdminBranch } from "./types";
import {
	useAdminAccount,
	useAdminBranches,
	useCreateBranch,
	useUpdateBranch,
} from "./use-admin-ops";

type BranchDraft = {
	name: string;
	address: string;
	phone: string;
	active: boolean;
};

type BranchErrors = Partial<Record<keyof BranchDraft, string>>;

function validateBranch(draft: BranchDraft): {
	errors: BranchErrors;
	payload: {
		name: string;
		address: string | null;
		phone: string | null;
		active: boolean;
	} | null;
} {
	const errors: BranchErrors = {};
	const name = draft.name.trim();
	if (name === "") {
		errors.name = "Branch name is required.";
	} else if (name.length > 120) {
		errors.name = "Branch name must be 120 characters or fewer.";
	}
	if (draft.address.trim().length > 300) {
		errors.address = "Address must be 300 characters or fewer.";
	}
	if (draft.phone.trim().length > 30) {
		errors.phone = "Phone must be 30 characters or fewer.";
	}
	if (Object.keys(errors).length > 0) {
		return { errors, payload: null };
	}
	return {
		errors,
		payload: {
			name,
			address: draft.address.trim() === "" ? null : draft.address.trim(),
			phone: draft.phone.trim() === "" ? null : draft.phone.trim(),
			active: draft.active,
		},
	};
}

type BranchDialogProps = {
	branch: AdminBranch | null;
	onClose: () => void;
};

function BranchDialog({ branch, onClose }: BranchDialogProps) {
	const createBranch = useCreateBranch();
	const updateBranch = useUpdateBranch();
	const [draft, setDraft] = useState<BranchDraft>(() => ({
		name: branch?.name ?? "",
		address: branch?.address ?? "",
		phone: branch?.phone ?? "",
		active: branch?.active ?? true,
	}));

	const { errors, payload } = validateBranch(draft);
	const mutation = branch ? updateBranch : createBranch;

	function update<K extends keyof BranchDraft>(key: K, value: BranchDraft[K]) {
		setDraft((current) => ({ ...current, [key]: value }));
	}

	function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
		event.preventDefault();
		if (!payload || mutation.isPending) {
			return;
		}
		if (branch) {
			updateBranch.mutate(
				{ branchId: branch.id, ...payload },
				{ onSuccess: onClose },
			);
		} else {
			createBranch.mutate(payload, { onSuccess: onClose });
		}
	}

	return (
		<Dialog
			open
			title={branch ? `Edit ${branch.name}` : "New branch"}
			onClose={onClose}
			closeDisabled={mutation.isPending}
		>
			<form
				onSubmit={handleSubmit}
				className="space-y-3"
				aria-label="Branch form"
			>
				<div className="space-y-1">
					<Label htmlFor="branch-name">Name</Label>
					<Input
						id="branch-name"
						value={draft.name}
						onChange={(event) => update("name", event.target.value)}
						aria-invalid={Boolean(errors.name)}
						disabled={mutation.isPending}
					/>
					{errors.name ? <FieldError message={errors.name} /> : null}
				</div>
				<div className="space-y-1">
					<Label htmlFor="branch-address">Address (optional)</Label>
					<Input
						id="branch-address"
						value={draft.address}
						onChange={(event) => update("address", event.target.value)}
						aria-invalid={Boolean(errors.address)}
						disabled={mutation.isPending}
					/>
					{errors.address ? <FieldError message={errors.address} /> : null}
				</div>
				<div className="space-y-1">
					<Label htmlFor="branch-phone">Phone (optional)</Label>
					<Input
						id="branch-phone"
						value={draft.phone}
						onChange={(event) => update("phone", event.target.value)}
						aria-invalid={Boolean(errors.phone)}
						disabled={mutation.isPending}
					/>
					{errors.phone ? <FieldError message={errors.phone} /> : null}
				</div>
				<div className="flex items-center gap-2">
					<input
						id="branch-active"
						type="checkbox"
						checked={draft.active}
						onChange={(event) => update("active", event.target.checked)}
						disabled={mutation.isPending}
						className="size-4"
					/>
					<Label htmlFor="branch-active">Active</Label>
				</div>

				{mutation.error ? (
					<p
						role="alert"
						className="border-destructive/40 bg-destructive/5 text-destructive border p-3 text-sm"
					>
						{getErrorMessage(mutation.error)}
					</p>
				) : null}

				<div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
					<Button
						type="button"
						variant="outline"
						className="min-h-11"
						onClick={onClose}
						disabled={mutation.isPending}
					>
						Cancel
					</Button>
					<Button
						type="submit"
						className="min-h-11"
						disabled={Boolean(Object.keys(errors).length) || mutation.isPending}
					>
						{mutation.isPending
							? "Saving…"
							: branch
								? "Save branch"
								: "Create branch"}
					</Button>
				</div>
			</form>
		</Dialog>
	);
}

/** Branch list with owner-only create/edit and per-branch settings forms. */
export function BranchesScreen() {
	const account = useAdminAccount();
	const branches = useAdminBranches();
	const isOwner = hasRole(account.data?.roles ?? [], "OWNER");
	const [creating, setCreating] = useState(false);
	const [editing, setEditing] = useState<AdminBranch | null>(null);

	return (
		<div className="space-y-6">
			<AdminPageHeader
				title="Branches"
				description="Branch contact details and the operational settings used for fittings, holds and discounts."
			/>

			{isOwner ? (
				<Button
					type="button"
					className="min-h-11"
					onClick={() => setCreating(true)}
				>
					New branch
				</Button>
			) : null}

			{branches.isPending ? (
				<div className="space-y-4">
					<Skeleton className="h-64 w-full" />
					<Skeleton className="h-64 w-full" />
				</div>
			) : branches.error ? (
				<StaffErrorState
					error={branches.error}
					title="Could not load branches"
					onRetry={() => branches.refetch()}
				/>
			) : branches.data.length === 0 ? (
				<p className="text-muted-foreground text-sm">
					No branches are configured yet.
				</p>
			) : (
				<ul className="space-y-6">
					{branches.data.map((branch) => (
						<li
							key={branch.id}
							aria-label={branch.name}
							className="bg-card text-card-foreground space-y-4 border p-4"
						>
							<div className="flex flex-wrap items-start justify-between gap-2">
								<div>
									<h2 className="text-lg font-semibold">{branch.name}</h2>
									<p className="text-muted-foreground text-sm">
										{branch.address ?? "No address"} ·{" "}
										{branch.phone ?? "No phone"}
									</p>
									<p className="text-xs">
										{branch.active ? "Active" : "Inactive"}
									</p>
								</div>
								{isOwner ? (
									<Button
										type="button"
										variant="outline"
										className="min-h-11"
										onClick={() => setEditing(branch)}
									>
										Edit branch
									</Button>
								) : null}
							</div>
							<BranchSettingsForm branchId={branch.id} canEdit={isOwner} />
						</li>
					))}
				</ul>
			)}

			{creating ? (
				<BranchDialog branch={null} onClose={() => setCreating(false)} />
			) : null}
			{editing ? (
				<BranchDialog branch={editing} onClose={() => setEditing(null)} />
			) : null}
		</div>
	);
}
