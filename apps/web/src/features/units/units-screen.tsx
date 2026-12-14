"use client";

import { Button } from "@jamcas-boutique/ui/components/button";
import { Input } from "@jamcas-boutique/ui/components/input";
import { Label } from "@jamcas-boutique/ui/components/label";
import { Skeleton } from "@jamcas-boutique/ui/components/skeleton";
import Link from "next/link";
import { useState } from "react";

import { StaffErrorState } from "@/app/staff/_components/staff-error-state";
import { isForbidden } from "@/app/staff/_lib/errors";
import { BranchSelector } from "@/features/inventory/branch-selector";

import { DamageUnitDialog } from "./damage-unit-dialog";
import { type GarmentUnitView, UNIT_STATUSES, type UnitStatus } from "./types";
import { UNIT_STATUS_LABELS } from "./unit-status-badge";
import { UnitTable } from "./unit-table";
import {
	useDamageUnit,
	useStaffUnits,
	useUnitAccount,
	useUnitBranches,
} from "./use-units";

const PAGE_SIZE = 20;

const SELECT_CLASS =
	"border-input bg-background focus-visible:border-ring focus-visible:ring-ring/50 h-11 w-full border px-3 text-sm outline-none focus-visible:ring-1 disabled:opacity-50";

function TableSkeleton() {
	return (
		<div className="space-y-2" role="status" aria-busy="true">
			<span className="sr-only">Loading units</span>
			<Skeleton className="h-11 w-full" />
			<Skeleton className="h-11 w-full" />
			<Skeleton className="h-11 w-full" />
		</div>
	);
}

/**
 * Staff unit inventory: every serialized garment at a branch with its status.
 * INVENTORY is read-only; OWNER/MANAGER can write off an in-stock unit (the API
 * still authorizes the branch).
 */
export function UnitsScreen() {
	const branches = useUnitBranches();
	const account = useUnitAccount();

	const [branchId, setBranchId] = useState<string | null>(null);
	const selectedBranchId = branchId ?? branches.data?.[0]?.id ?? null;
	const [status, setStatus] = useState<UnitStatus | "ALL">("ALL");
	const [searchDraft, setSearchDraft] = useState("");
	const [search, setSearch] = useState("");
	const [offset, setOffset] = useState(0);

	const units = useStaffUnits({
		branchId: selectedBranchId,
		status,
		search,
		limit: PAGE_SIZE,
		offset,
	});
	const damage = useDamageUnit();

	const [damageTarget, setDamageTarget] = useState<GarmentUnitView | null>(
		null,
	);
	const [notice, setNotice] = useState<string | null>(null);

	const roles = account.data?.roles ?? [];
	const canDamage = roles.some(
		(assignment) =>
			assignment.role === "OWNER" || assignment.role === "MANAGER",
	);
	const branchNames = new Map(
		(branches.data ?? []).map((branch) => [branch.id, branch.name]),
	);

	function changeBranch(nextBranchId: string) {
		setBranchId(nextBranchId);
		setOffset(0);
	}

	function changeStatus(value: UnitStatus | "ALL") {
		setStatus(value);
		setOffset(0);
	}

	function applySearch(event: React.FormEvent<HTMLFormElement>) {
		event.preventDefault();
		setSearch(searchDraft.trim());
		setOffset(0);
	}

	function clearSearch() {
		setSearchDraft("");
		setSearch("");
		setOffset(0);
	}

	function openDamage(unit: GarmentUnitView) {
		damage.reset();
		setNotice(null);
		setDamageTarget(unit);
	}

	function submitDamage(reason: string) {
		if (!damageTarget) {
			return;
		}
		const serial = damageTarget.serial;
		damage.mutate(
			{ unitId: damageTarget.id, reason },
			{
				onSuccess: () => {
					setDamageTarget(null);
					setNotice(`${serial} marked damaged and removed from stock.`);
				},
			},
		);
	}

	const total = units.data?.total ?? 0;

	return (
		<div className="space-y-6">
			<div className="flex flex-wrap items-start justify-between gap-3">
				<div>
					<h1 className="text-2xl font-semibold">Serialized units</h1>
					<p className="text-muted-foreground text-sm">
						One row per physical garment: serial, manufacturer code, branch and
						status. Every write-off is audited.
					</p>
				</div>
				<Link
					href="/staff/inventory"
					className="border-border hover:bg-muted inline-flex min-h-11 items-center border px-4 text-sm font-medium"
				>
					Back to stock
				</Link>
			</div>

			{branches.isPending ? (
				<Skeleton className="h-11 w-full max-w-sm" />
			) : branches.error ? (
				<StaffErrorState
					error={branches.error}
					title="Could not load branches"
					onRetry={() => branches.refetch()}
				/>
			) : branches.data.length === 0 ? (
				<p className="text-muted-foreground text-sm">
					No active branches are configured.
				</p>
			) : (
				<div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_2fr]">
					<BranchSelector
						branches={branches.data}
						value={selectedBranchId}
						onChange={changeBranch}
						disabled={units.isFetching}
					/>

					<div className="space-y-2">
						<Label htmlFor="unit-status-filter" className="text-sm">
							Status
						</Label>
						<select
							id="unit-status-filter"
							value={status}
							onChange={(event) =>
								changeStatus(event.target.value as UnitStatus | "ALL")
							}
							className={SELECT_CLASS}
						>
							<option value="ALL">All statuses</option>
							{UNIT_STATUSES.map((value) => (
								<option key={value} value={value}>
									{UNIT_STATUS_LABELS[value]}
								</option>
							))}
						</select>
					</div>

					<form onSubmit={applySearch} className="space-y-2">
						<Label htmlFor="unit-search" className="text-sm">
							Search serial, code or SKU
						</Label>
						<div className="flex gap-2">
							<Input
								id="unit-search"
								value={searchDraft}
								onChange={(event) => setSearchDraft(event.target.value)}
								maxLength={100}
								className="h-11"
								placeholder="e.g. JCB-DRESS-M-BLK-000001"
							/>
							<Button type="submit" variant="outline" className="min-h-11">
								Search
							</Button>
							{search ? (
								<Button
									type="button"
									variant="ghost"
									className="min-h-11"
									onClick={clearSearch}
								>
									Clear
								</Button>
							) : null}
						</div>
					</form>
				</div>
			)}

			{notice ? (
				<p role="status" className="bg-muted/50 border p-3 text-sm">
					{notice}
				</p>
			) : null}

			{units.isPending && selectedBranchId ? (
				<TableSkeleton />
			) : units.error ? (
				<StaffErrorState
					error={units.error}
					title={isForbidden(units.error) ? undefined : "Could not load units"}
					onRetry={isForbidden(units.error) ? undefined : () => units.refetch()}
				/>
			) : (
				<UnitTable
					units={units.data?.items ?? []}
					branchNames={branchNames}
					canDamage={canDamage}
					onDamage={openDamage}
				/>
			)}

			{units.data && total > PAGE_SIZE ? (
				<nav
					aria-label="Pagination"
					className="flex flex-wrap items-center justify-between gap-2 text-sm"
				>
					<p className="text-muted-foreground">
						Showing {offset + 1}–{Math.min(offset + PAGE_SIZE, total)} of{" "}
						{total}
					</p>
					<div className="flex gap-2">
						<Button
							type="button"
							variant="outline"
							className="min-h-11"
							disabled={offset === 0 || units.isFetching}
							onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))}
						>
							Previous
						</Button>
						<Button
							type="button"
							variant="outline"
							className="min-h-11"
							disabled={offset + PAGE_SIZE >= total || units.isFetching}
							onClick={() => setOffset(offset + PAGE_SIZE)}
						>
							Next
						</Button>
					</div>
				</nav>
			) : null}

			<DamageUnitDialog
				key={`damage-${damageTarget?.id ?? "closed"}`}
				open={damageTarget !== null}
				unit={
					damageTarget
						? { serial: damageTarget.serial, sku: damageTarget.sku }
						: null
				}
				onClose={() => setDamageTarget(null)}
				onSubmit={submitDamage}
				isPending={damage.isPending}
				error={damage.error}
			/>
		</div>
	);
}
