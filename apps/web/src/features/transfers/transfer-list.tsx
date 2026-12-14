"use client";

import { Button } from "@jamcas-boutique/ui/components/button";
import {
	Empty,
	EmptyDescription,
	EmptyHeader,
	EmptyTitle,
} from "@jamcas-boutique/ui/components/empty";
import { useState } from "react";

import { Dialog } from "@/app/staff/_components/dialog";
import { getErrorMessage } from "@/app/staff/_lib/errors";
import { formatDateTime, formatVariant } from "@/app/staff/_lib/format";

import { TransferStatusBadge } from "./transfer-status-badge";
import type { TransferAction, TransferView } from "./types";

type PendingAction = {
	transfer: TransferView;
	action: TransferAction;
};

const ACTION_COPY: Record<
	TransferAction,
	{
		title: string;
		confirmLabel: string;
		description: (transfer: TransferView) => string;
	}
> = {
	dispatch: {
		title: "Dispatch transfer?",
		confirmLabel: "Dispatch",
		description: (transfer) =>
			`Stock leaves ${transfer.fromBranch.name} and is in transit to ${transfer.toBranch.name}.`,
	},
	receive: {
		title: "Receive transfer?",
		confirmLabel: "Receive",
		description: (transfer) =>
			`Stock is added to ${transfer.toBranch.name}. A transfer can only be received once.`,
	},
	cancel: {
		title: "Cancel transfer?",
		confirmLabel: "Cancel transfer",
		description: (transfer) =>
			transfer.status === "DISPATCHED"
				? `The dispatched stock is returned to ${transfer.fromBranch.name}.`
				: "The pending transfer is cancelled. No stock has moved yet.",
	},
};

type TransferListProps = {
	transfers: TransferView[];
	onDispatch: (transferId: string) => void;
	onReceive: (transferId: string) => void;
	onCancel: (transferId: string) => void;
	actionPending?: { transferId: string; action: TransferAction } | null;
	actionError?: unknown;
};

function actionsFor(status: TransferView["status"]): TransferAction[] {
	switch (status) {
		case "PENDING":
			return ["dispatch", "cancel"];
		case "DISPATCHED":
			return ["receive", "cancel"];
		default:
			return [];
	}
}

export function TransferList({
	transfers,
	onDispatch,
	onReceive,
	onCancel,
	actionPending,
	actionError,
}: TransferListProps) {
	const [pending, setPending] = useState<PendingAction | null>(null);
	const pendingCopy = pending ? ACTION_COPY[pending.action] : null;

	function confirmPending() {
		if (!pending) {
			return;
		}
		if (pending.action === "dispatch") {
			onDispatch(pending.transfer.id);
		} else if (pending.action === "receive") {
			onReceive(pending.transfer.id);
		} else {
			onCancel(pending.transfer.id);
		}
		setPending(null);
	}

	if (transfers.length === 0) {
		return (
			<Empty className="border">
				<EmptyHeader>
					<EmptyTitle>No transfers found</EmptyTitle>
					<EmptyDescription>
						Create a transfer to move stock between branches, or change the
						status filter.
					</EmptyDescription>
				</EmptyHeader>
			</Empty>
		);
	}

	return (
		<div className="space-y-3">
			{actionError ? (
				<p
					role="alert"
					className="border-destructive/40 bg-destructive/5 text-destructive border p-3 text-sm"
				>
					{getErrorMessage(actionError)}
				</p>
			) : null}

			{transfers.map((transfer) => {
				const actions = actionsFor(transfer.status);
				const busy = actionPending?.transferId === transfer.id;
				return (
					<article
						key={transfer.id}
						aria-labelledby={`transfer-${transfer.id}`}
						className="space-y-3 border p-4"
					>
						<div className="flex flex-wrap items-start justify-between gap-2">
							<div>
								<h3 id={`transfer-${transfer.id}`} className="font-medium">
									{transfer.reference}
								</h3>
								<p className="text-muted-foreground text-xs">
									Created {formatDateTime(transfer.createdAt)}
								</p>
							</div>
							<TransferStatusBadge status={transfer.status} />
						</div>

						<p className="text-sm">
							<span className="font-medium">{transfer.fromBranch.name}</span>
							<span className="text-muted-foreground"> → </span>
							<span className="font-medium">{transfer.toBranch.name}</span>
						</p>

						<ul className="space-y-1 text-sm">
							{transfer.items.map((item) => (
								<li key={item.id} className="flex justify-between gap-3">
									<span>
										{item.product.name} · {item.sku} ·{" "}
										{formatVariant(item.size, item.colour)}
									</span>
									<span className="tabular-nums">×{item.quantity}</span>
								</li>
							))}
						</ul>

						{actions.length > 0 ? (
							<div className="flex flex-wrap gap-2">
								{actions.map((action) => (
									<Button
										key={action}
										type="button"
										size="sm"
										variant={action === "cancel" ? "outline" : "default"}
										className="min-h-11"
										disabled={busy}
										onClick={() => setPending({ transfer, action })}
										aria-label={`${ACTION_COPY[action].confirmLabel} ${transfer.reference}`}
									>
										{ACTION_COPY[action].confirmLabel}
									</Button>
								))}
							</div>
						) : null}
					</article>
				);
			})}

			<Dialog
				open={pending !== null}
				title={pendingCopy?.title ?? ""}
				description={
					pending && pendingCopy
						? pendingCopy.description(pending.transfer)
						: undefined
				}
				onClose={() => setPending(null)}
				footer={
					<>
						<Button
							type="button"
							variant="outline"
							className="min-h-11"
							onClick={() => setPending(null)}
						>
							Keep transfer
						</Button>
						<Button
							type="button"
							data-autofocus
							variant={pending?.action === "cancel" ? "destructive" : "default"}
							className="min-h-11"
							onClick={confirmPending}
						>
							{pendingCopy?.confirmLabel ?? "Confirm"}
						</Button>
					</>
				}
			>
				{pending ? (
					<p className="text-sm">
						Reference <strong>{pending.transfer.reference}</strong>
					</p>
				) : null}
			</Dialog>
		</div>
	);
}
