"use client";

import { Button } from "@jamcas-boutique/ui/components/button";
import { Label } from "@jamcas-boutique/ui/components/label";
import { Skeleton } from "@jamcas-boutique/ui/components/skeleton";
import { Textarea } from "@jamcas-boutique/ui/components/textarea";
import { useId, useState } from "react";

import { Dialog } from "@/app/staff/_components/dialog";
import { StaffErrorState } from "@/app/staff/_components/staff-error-state";
import { isForbidden } from "@/app/staff/_lib/errors";
import { formatDateTime } from "@/app/staff/_lib/format";

import { getReturnErrorMessage } from "./errors";
import {
	detailRefundTotal,
	formatReturnDateTime,
	formatReturnMoney,
	nonRestockableQuantity,
	restockableQuantity,
} from "./format";
import {
	ReturnHistorySection,
	ReturnItemsSection,
	ReturnReasonSection,
	ReturnRefundsSection,
} from "./return-detail-sections";
import { ReturnStatusBadge } from "./return-status-badge";
import { availableStaffActions, type StaffAction } from "./status";
import {
	useApproveReturn,
	useCancelReturn,
	useCompleteReturn,
	useReceiveReturn,
	useRejectReturn,
	useReturnAccount,
	useReturnDetail,
} from "./use-returns";

const ACTION_LABELS: Record<StaffAction, string> = {
	approve: "Approve",
	reject: "Reject",
	receive: "Receive items",
	complete: "Complete and refund",
	cancel: "Cancel return",
};

function DetailSkeleton() {
	return (
		<div className="space-y-2" role="status" aria-busy="true">
			<span className="sr-only">Loading return</span>
			<Skeleton className="h-11 w-full" />
			<Skeleton className="h-32 w-full" />
			<Skeleton className="h-11 w-full" />
		</div>
	);
}

/**
 * Staff return detail with the actions the current status and role allow.
 * Every transition is authorized and validated by the API; this dialog only
 * avoids offering impossible actions.
 */
export function StaffReturnDialog({
	returnId,
	onClose,
}: {
	returnId: string;
	onClose: () => void;
}) {
	const detailQuery = useReturnDetail(returnId);
	const account = useReturnAccount();
	const approve = useApproveReturn();
	const reject = useRejectReturn();
	const receive = useReceiveReturn();
	const complete = useCompleteReturn();
	const cancel = useCancelReturn();

	const [pendingAction, setPendingAction] = useState<StaffAction | null>(null);
	const [reason, setReason] = useState("");
	const [reasonError, setReasonError] = useState<string | null>(null);
	const [notice, setNotice] = useState<string | null>(null);
	const reasonId = useId();

	const detail = detailQuery.data;
	const actionPending =
		approve.isPending ||
		reject.isPending ||
		receive.isPending ||
		complete.isPending ||
		cancel.isPending;
	const actionError =
		approve.error ??
		reject.error ??
		receive.error ??
		complete.error ??
		cancel.error;

	function resetMutations() {
		approve.reset();
		reject.reset();
		receive.reset();
		complete.reset();
		cancel.reset();
		setReason("");
		setReasonError(null);
		setNotice(null);
	}

	function startAction(action: StaffAction) {
		resetMutations();
		setPendingAction(action);
	}

	function handleConfirm() {
		if (!detail || !pendingAction) {
			return;
		}

		if (pendingAction === "reject" && reason.trim() === "") {
			setReasonError("Enter a reason for rejecting this return.");
			return;
		}

		const options = {
			onSuccess: () => {
				setNotice(`${ACTION_LABELS[pendingAction]} saved.`);
				setPendingAction(null);
				setReason("");
			},
		};

		switch (pendingAction) {
			case "approve":
				approve.mutate({ returnId: detail.id }, options);
				break;
			case "reject":
				reject.mutate({ returnId: detail.id, reason: reason.trim() }, options);
				break;
			case "receive":
				receive.mutate({ returnId: detail.id }, options);
				break;
			case "complete":
				complete.mutate({ returnId: detail.id }, options);
				break;
			case "cancel":
				cancel.mutate(
					{
						returnId: detail.id,
						reason: reason.trim() === "" ? undefined : reason.trim(),
					},
					options,
				);
				break;
		}
	}

	const actions = detail
		? availableStaffActions({
				status: detail.status,
				branchId: detail.branch.id,
				roles: account.data?.roles ?? [],
			})
		: [];
	const refundTotal = detail ? detailRefundTotal(detail) : 0;

	return (
		<Dialog
			open
			title={detail ? `Return ${detail.reference}` : "Return details"}
			description={detail ? detail.branch.name : undefined}
			onClose={onClose}
			closeDisabled={actionPending}
			footer={
				<Button
					type="button"
					variant="outline"
					className="min-h-11"
					onClick={onClose}
					disabled={actionPending}
				>
					Close
				</Button>
			}
		>
			{detailQuery.isPending ? (
				<DetailSkeleton />
			) : detailQuery.error ? (
				<StaffErrorState
					error={detailQuery.error}
					title={
						isForbidden(detailQuery.error) ? undefined : "Could not load return"
					}
					onRetry={
						isForbidden(detailQuery.error)
							? undefined
							: () => detailQuery.refetch()
					}
				/>
			) : detail ? (
				<div className="space-y-5">
					<div className="flex flex-wrap items-center gap-2">
						<ReturnStatusBadge status={detail.status} />
						<span className="text-muted-foreground text-xs">
							Requested {formatReturnDateTime(detail.createdAt)}
						</span>
					</div>

					<dl className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
						<div>
							<dt className="text-muted-foreground text-xs">Sale</dt>
							<dd className="font-mono text-xs">
								{detail.sale.reference} ·{" "}
								{formatReturnMoney(detail.sale.totalMinor)}
							</dd>
							<dd className="text-muted-foreground text-xs">
								Completed{" "}
								{detail.sale.completedAt
									? formatDateTime(detail.sale.completedAt)
									: "date not recorded"}
							</dd>
						</div>
						<div>
							<dt className="text-muted-foreground text-xs">Customer</dt>
							<dd>
								{detail.customerProfile?.fullName ??
									detail.customerProfile?.phone ??
									"Walk-in customer"}
							</dd>
							{detail.customerProfile?.phone ? (
								<dd className="text-muted-foreground text-xs">
									{detail.customerProfile.phone}
								</dd>
							) : null}
						</div>
						<div>
							<dt className="text-muted-foreground text-xs">Refund total</dt>
							<dd className="tabular-nums">{formatReturnMoney(refundTotal)}</dd>
						</div>
						<div>
							<dt className="text-muted-foreground text-xs">Updated</dt>
							<dd>{formatReturnDateTime(detail.updatedAt)}</dd>
						</div>
					</dl>

					<ReturnReasonSection detail={detail} />
					<ReturnItemsSection detail={detail} />
					<ReturnRefundsSection detail={detail} />
					<ReturnHistorySection detail={detail} />

					<section
						className="space-y-3"
						aria-labelledby="return-actions-heading"
					>
						<h3 id="return-actions-heading" className="text-base font-semibold">
							Actions
						</h3>

						{notice ? (
							<p role="status" className="bg-muted/50 border p-3 text-sm">
								{notice}
							</p>
						) : null}

						{actionError ? (
							<div role="alert" className="space-y-1">
								<p className="border-destructive/40 bg-destructive/5 text-destructive border p-3 text-sm">
									{getReturnErrorMessage(actionError)}
								</p>
							</div>
						) : null}

						<div className="flex flex-wrap gap-2">
							{actions.map((action) => (
								<Button
									key={action}
									type="button"
									variant={
										action === "reject" || action === "cancel"
											? "destructive"
											: action === "approve" || action === "complete"
												? "default"
												: "outline"
									}
									className="min-h-11"
									onClick={() => startAction(action)}
									disabled={actionPending}
								>
									{ACTION_LABELS[action]}
								</Button>
							))}
							{actions.length === 0 ? (
								<p className="text-muted-foreground text-sm">
									No actions are available for your role at this status.
								</p>
							) : null}
						</div>

						{pendingAction ? (
							<fieldset className="space-y-3 border p-3">
								<legend className="text-sm font-medium">
									{ACTION_LABELS[pendingAction]}?
								</legend>

								{pendingAction === "approve" ? (
									<p className="text-muted-foreground text-sm">
										Approve the return so the customer can bring the items to{" "}
										{detail.branch.name}.
									</p>
								) : null}

								{pendingAction === "reject" ? (
									<div className="space-y-1">
										<p className="text-muted-foreground text-sm">
											Rejecting closes the return. The reason is stored in the
											history.
										</p>
										<Label htmlFor={reasonId} className="text-sm">
											Reason for rejection
										</Label>
										<Textarea
											id={reasonId}
											value={reason}
											onChange={(event) => {
												setReason(event.target.value);
												setReasonError(null);
											}}
											maxLength={500}
											aria-invalid={Boolean(reasonError)}
											className="min-h-20"
										/>
										{reasonError ? (
											<p className="text-destructive text-xs">{reasonError}</p>
										) : null}
									</div>
								) : null}

								{pendingAction === "receive" ? (
									<div className="space-y-1 text-sm">
										<p className="text-muted-foreground">
											Confirm the garments have arrived at the branch.
										</p>
										<p>
											{`${restockableQuantity(detail.items)} item(s) will go back on the shelf (sellable and marked for restock).`}
										</p>
										<p>
											{`${nonRestockableQuantity(detail.items)} item(s) will not be restocked (damaged or kept out of stock).`}
										</p>
									</div>
								) : null}

								{pendingAction === "complete" ? (
									<div className="space-y-2 text-sm">
										<p className="text-muted-foreground">
											The refund below is recorded against the original
											payments. This cannot be undone.
										</p>
										<ul className="space-y-1">
											{detail.items.map((item) => (
												<li
													key={item.id}
													className="flex flex-wrap justify-between gap-2"
												>
													<span>
														{item.saleItem.productNameSnapshot} ×{" "}
														{item.quantity}
													</span>
													<span className="tabular-nums">
														{formatReturnMoney(item.refundMinor)}
													</span>
												</li>
											))}
										</ul>
										<p className="flex flex-wrap justify-between gap-2 border-t pt-2 font-medium">
											<span>Total refund</span>
											<span className="tabular-nums">
												{formatReturnMoney(refundTotal)}
											</span>
										</p>
										<p className="text-muted-foreground">
											Loyalty points used as tender on this sale are restored,
											and points earned on the refunded amount are reversed.
											Card refunds stay pending until the provider settles them.
										</p>
									</div>
								) : null}

								{pendingAction === "cancel" ? (
									<div className="space-y-1">
										<p className="text-muted-foreground text-sm">
											Cancelling closes the return without a refund. The reason
											is optional and stored in the history.
										</p>
										<Label htmlFor={reasonId} className="text-sm">
											Reason (optional)
										</Label>
										<Textarea
											id={reasonId}
											value={reason}
											onChange={(event) => setReason(event.target.value)}
											maxLength={500}
											className="min-h-16"
										/>
									</div>
								) : null}

								<div className="flex flex-wrap gap-2">
									<Button
										type="button"
										variant={
											pendingAction === "reject" || pendingAction === "cancel"
												? "destructive"
												: "default"
										}
										className="min-h-11"
										onClick={handleConfirm}
										disabled={actionPending}
									>
										{actionPending ? "Saving…" : ACTION_LABELS[pendingAction]}
									</Button>
									<Button
										type="button"
										variant="outline"
										className="min-h-11"
										onClick={() => setPendingAction(null)}
										disabled={actionPending}
									>
										Keep as is
									</Button>
								</div>
							</fieldset>
						) : null}
					</section>
				</div>
			) : null}
		</Dialog>
	);
}
