"use client";

import { Label } from "@jamcas-boutique/ui/components/label";
import { Skeleton } from "@jamcas-boutique/ui/components/skeleton";
import { useState } from "react";

import { StaffErrorState } from "@/app/staff/_components/staff-error-state";
import { isForbidden } from "@/app/staff/_lib/errors";

import { CreateTransferForm } from "./create-transfer-form";
import { TRANSFER_STATUS_LABELS, TRANSFER_STATUSES } from "./status";
import { TransferList } from "./transfer-list";
import type {
	BranchOption,
	CreateTransferValues,
	SourceVariant,
	TransferAction,
	TransferStatus,
} from "./types";
import {
	useBranches,
	useCancelTransfer,
	useCreateTransfer,
	useDispatchTransfer,
	useReceiveTransfer,
	useSourceProducts,
	useTransfers,
} from "./use-transfers";

const SELECT_CLASS =
	"border-input bg-background focus-visible:border-ring focus-visible:ring-ring/50 h-11 w-full border px-3 text-sm outline-none focus-visible:ring-1";

export function TransfersScreen() {
	const branches = useBranches();
	const [fromBranchId, setFromBranchId] = useState<string | null>(null);
	const [toBranchId, setToBranchId] = useState<string | null>(null);
	const [status, setStatus] = useState<TransferStatus | "ALL">("ALL");
	const [notice, setNotice] = useState<string | null>(null);
	const [formKey, setFormKey] = useState(0);
	const [pendingAction, setPendingAction] = useState<{
		transferId: string;
		action: TransferAction;
	} | null>(null);

	const resolvedFromBranchId = fromBranchId ?? branches.data?.[0]?.id ?? null;
	const resolvedToBranchId =
		toBranchId ??
		branches.data?.find((branch) => branch.id !== resolvedFromBranchId)?.id ??
		null;

	const transfers = useTransfers(status);
	const sourceProducts = useSourceProducts(resolvedFromBranchId);
	const createTransfer = useCreateTransfer();
	const dispatchTransfer = useDispatchTransfer();
	const receiveTransfer = useReceiveTransfer();
	const cancelTransfer = useCancelTransfer();

	const branchOptions: BranchOption[] = branches.data ?? [];
	const sourceVariants: SourceVariant[] = (sourceProducts.data ?? []).flatMap(
		(product) =>
			product.variants
				.filter((variant) => (variant.availability?.available ?? 0) > 0)
				.map((variant) => ({
					variantId: variant.id,
					sku: variant.sku,
					productName: product.name,
					size: variant.size,
					colour: variant.colour,
					available: variant.availability?.available ?? 0,
					trackingMode: variant.trackingMode,
				})),
	);

	const actionError =
		dispatchTransfer.error ?? receiveTransfer.error ?? cancelTransfer.error;
	const transfersForbidden = transfers.error
		? isForbidden(transfers.error)
		: false;

	const ACTION_PAST: Record<TransferAction, string> = {
		dispatch: "dispatched",
		receive: "received",
		cancel: "cancelled",
	};

	function handleCreate(values: CreateTransferValues) {
		createTransfer.mutate(values, {
			onSuccess: (transfer) => {
				setNotice(`Transfer ${transfer.reference} created.`);
				setFormKey((key) => key + 1);
			},
		});
	}

	function handleAction(transferId: string, action: TransferAction) {
		dispatchTransfer.reset();
		receiveTransfer.reset();
		cancelTransfer.reset();
		setNotice(null);
		setPendingAction({ transferId, action });

		const callbacks = {
			onSuccess: () => setNotice(`Transfer ${ACTION_PAST[action]}.`),
			onSettled: () => setPendingAction(null),
		};

		if (action === "dispatch") {
			dispatchTransfer.mutate({ transferId }, callbacks);
		} else if (action === "receive") {
			receiveTransfer.mutate({ transferId }, callbacks);
		} else {
			cancelTransfer.mutate({ transferId }, callbacks);
		}
	}

	return (
		<div className="space-y-6">
			<div>
				<h1 className="text-2xl font-semibold">Stock transfers</h1>
				<p className="text-muted-foreground text-sm">
					Move stock between branches. Destination stock increases only when the
					transfer is received.
				</p>
			</div>

			{notice ? (
				<p role="status" className="bg-muted/50 border p-3 text-sm">
					{notice}
				</p>
			) : null}

			<section className="space-y-4" aria-labelledby="transfer-list-heading">
				<div className="flex flex-wrap items-end justify-between gap-4">
					<h2 id="transfer-list-heading" className="text-lg font-semibold">
						Transfers
					</h2>
					<div className="w-full max-w-xs space-y-2">
						<Label htmlFor="transfer-status-filter" className="text-sm">
							Status filter
						</Label>
						<select
							id="transfer-status-filter"
							value={status}
							onChange={(event) =>
								setStatus(event.target.value as TransferStatus | "ALL")
							}
							className={SELECT_CLASS}
						>
							<option value="ALL">All statuses</option>
							{TRANSFER_STATUSES.map((value) => (
								<option key={value} value={value}>
									{TRANSFER_STATUS_LABELS[value]}
								</option>
							))}
						</select>
					</div>
				</div>

				{transfers.isPending ? (
					<div className="space-y-2">
						<Skeleton className="h-28 w-full" />
						<Skeleton className="h-28 w-full" />
					</div>
				) : transfers.error ? (
					<StaffErrorState
						error={transfers.error}
						title="Could not load transfers"
						onRetry={() => transfers.refetch()}
					/>
				) : (
					<TransferList
						transfers={transfers.data ?? []}
						onDispatch={(transferId) => handleAction(transferId, "dispatch")}
						onReceive={(transferId) => handleAction(transferId, "receive")}
						onCancel={(transferId) => handleAction(transferId, "cancel")}
						actionPending={pendingAction}
						actionError={actionError}
					/>
				)}
			</section>

			{transfersForbidden ? null : (
				<section
					className="space-y-4"
					aria-labelledby="create-transfer-heading"
				>
					<h2 id="create-transfer-heading" className="sr-only">
						Create a transfer
					</h2>
					{branches.isPending ? (
						<Skeleton className="h-64 w-full" />
					) : branches.error ? (
						<StaffErrorState
							error={branches.error}
							title="Could not load branches"
							onRetry={() => branches.refetch()}
						/>
					) : (
						<CreateTransferForm
							key={formKey}
							branches={branchOptions}
							fromBranchId={resolvedFromBranchId}
							toBranchId={resolvedToBranchId}
							onFromBranchChange={setFromBranchId}
							onToBranchChange={setToBranchId}
							sourceVariants={sourceVariants}
							sourceLoading={
								resolvedFromBranchId !== null && sourceProducts.isPending
							}
							sourceError={sourceProducts.error}
							onSubmit={handleCreate}
							isPending={createTransfer.isPending}
							error={createTransfer.error}
						/>
					)}
				</section>
			)}
		</div>
	);
}
