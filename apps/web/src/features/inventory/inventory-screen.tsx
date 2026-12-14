"use client";

import { Skeleton } from "@jamcas-boutique/ui/components/skeleton";
import Link from "next/link";
import { useState } from "react";

import { StaffErrorState } from "@/app/staff/_components/staff-error-state";
import { isForbidden } from "@/app/staff/_lib/errors";

import { AdjustStockDialog } from "./adjust-stock-dialog";
import { BranchSelector } from "./branch-selector";
import { InventoryTable } from "./inventory-table";
import { ReceiveStockDialog } from "./receive-stock-dialog";
import type {
	AdjustStockValues,
	InventoryRow,
	ReceiveStockValues,
} from "./types";
import {
	useAdjustStock,
	useBranches,
	useBranchInventory,
	useReceiveStock,
} from "./use-inventory";

function TableSkeleton() {
	return (
		<div className="space-y-2">
			<Skeleton className="h-11 w-full" />
			<Skeleton className="h-11 w-full" />
			<Skeleton className="h-11 w-full" />
		</div>
	);
}

export function InventoryScreen() {
	const branches = useBranches();
	const [branchId, setBranchId] = useState<string | null>(null);
	const selectedBranchId = branchId ?? branches.data?.[0]?.id ?? null;
	const selectedBranchName = branches.data?.find(
		(branch) => branch.id === selectedBranchId,
	)?.name;

	const inventory = useBranchInventory(selectedBranchId);
	const adjust = useAdjustStock();
	const receive = useReceiveStock();

	const [adjustRow, setAdjustRow] = useState<InventoryRow | null>(null);
	const [receiveRow, setReceiveRow] = useState<InventoryRow | null>(null);
	const [notice, setNotice] = useState<string | null>(null);

	function openAdjust(row: InventoryRow) {
		adjust.reset();
		setNotice(null);
		setAdjustRow(row);
	}

	function openReceive(row: InventoryRow) {
		receive.reset();
		setNotice(null);
		setReceiveRow(row);
	}

	function submitAdjust(values: AdjustStockValues) {
		if (!adjustRow || !selectedBranchId) {
			return;
		}
		const sku = adjustRow.sku;
		adjust.mutate(
			{
				variantId: adjustRow.variantId,
				branchId: selectedBranchId,
				...values,
			},
			{
				onSuccess: () => {
					setAdjustRow(null);
					setNotice(`Stock adjusted for ${sku}.`);
				},
			},
		);
	}

	function submitReceive(values: ReceiveStockValues) {
		if (!receiveRow || !selectedBranchId) {
			return;
		}
		const sku = receiveRow.sku;
		receive.mutate(
			{
				variantId: receiveRow.variantId,
				branchId: selectedBranchId,
				...values,
			},
			{
				onSuccess: () => {
					setReceiveRow(null);
					setNotice(`Stock received for ${sku}.`);
				},
			},
		);
	}

	return (
		<div className="space-y-6">
			<div className="flex flex-wrap items-start justify-between gap-3">
				<div>
					<h1 className="text-2xl font-semibold">Branch inventory</h1>
					<p className="text-muted-foreground text-sm">
						Check stock, correct counts and receive deliveries. Every change
						writes an auditable stock movement.
					</p>
				</div>
				<Link
					href="/staff/units"
					className="border-border hover:bg-muted inline-flex min-h-11 items-center border px-4 text-sm font-medium"
				>
					Serialized units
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
				<BranchSelector
					branches={branches.data}
					value={selectedBranchId}
					onChange={setBranchId}
					disabled={inventory.isFetching}
				/>
			)}

			{notice ? (
				<p role="status" className="bg-muted/50 border p-3 text-sm">
					{notice}
				</p>
			) : null}

			{inventory.isPending && selectedBranchId ? (
				<TableSkeleton />
			) : inventory.error ? (
				<StaffErrorState
					error={inventory.error}
					title={
						isForbidden(inventory.error)
							? undefined
							: "Could not load inventory"
					}
					onRetry={
						isForbidden(inventory.error) ? undefined : () => inventory.refetch()
					}
				/>
			) : (
				<InventoryTable
					rows={inventory.data ?? []}
					branchName={selectedBranchName}
					onAdjust={openAdjust}
					onReceive={openReceive}
				/>
			)}

			<AdjustStockDialog
				key={`adjust-${adjustRow?.inventoryId ?? "closed"}`}
				open={adjustRow !== null}
				row={adjustRow}
				onClose={() => setAdjustRow(null)}
				onSubmit={submitAdjust}
				isPending={adjust.isPending}
				error={adjust.error}
			/>

			<ReceiveStockDialog
				key={`receive-${receiveRow?.inventoryId ?? "closed"}`}
				open={receiveRow !== null}
				row={receiveRow}
				onClose={() => setReceiveRow(null)}
				onSubmit={submitReceive}
				isPending={receive.isPending}
				error={receive.error}
			/>
		</div>
	);
}
