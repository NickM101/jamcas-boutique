"use client";

import { Button } from "@jamcas-boutique/ui/components/button";
import { Label } from "@jamcas-boutique/ui/components/label";
import { Skeleton } from "@jamcas-boutique/ui/components/skeleton";
import { Textarea } from "@jamcas-boutique/ui/components/textarea";
import { useId, useState } from "react";

import { Dialog } from "@/app/staff/_components/dialog";

import { getReturnErrorMessage } from "./errors";
import { formatReturnDateTime, formatReturnMoney } from "./format";
import {
	ReturnHistorySection,
	ReturnItemsSection,
	ReturnReasonSection,
	ReturnRefundsSection,
} from "./return-detail-sections";
import { ReturnStatusBadge } from "./return-status-badge";
import { canCustomerCancel } from "./status";
import { useCancelReturn, useReturnDetail } from "./use-returns";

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
 * Read-only return detail for the owning customer, with a two-step cancel for
 * returns that are still requested.
 */
export function CustomerReturnDialog({
	returnId,
	onClose,
}: {
	returnId: string;
	onClose: () => void;
}) {
	const detailQuery = useReturnDetail(returnId);
	const cancelReturn = useCancelReturn();
	const [confirmingCancel, setConfirmingCancel] = useState(false);
	const [cancelReason, setCancelReason] = useState("");
	const [notice, setNotice] = useState<string | null>(null);
	const cancelReasonId = useId();

	const detail = detailQuery.data;

	function handleCancel() {
		if (!detail) {
			return;
		}
		cancelReturn.mutate(
			{
				returnId: detail.id,
				reason: cancelReason.trim() === "" ? undefined : cancelReason.trim(),
			},
			{
				onSuccess: () => {
					setConfirmingCancel(false);
					setCancelReason("");
					setNotice("Return cancelled.");
				},
			},
		);
	}

	return (
		<Dialog
			open
			title={detail ? `Return ${detail.reference}` : "Return details"}
			description={detail ? `Sale ${detail.sale.reference}` : undefined}
			onClose={onClose}
			closeDisabled={cancelReturn.isPending}
			footer={
				<Button
					type="button"
					variant="outline"
					className="min-h-11"
					onClick={onClose}
					disabled={cancelReturn.isPending}
				>
					Close
				</Button>
			}
		>
			{detailQuery.isPending ? (
				<DetailSkeleton />
			) : detailQuery.error ? (
				<div
					role="alert"
					className="border-destructive/40 bg-destructive/5 space-y-3 border p-4"
				>
					<h3 className="text-base font-semibold">
						Could not load this return
					</h3>
					<p className="text-sm">{getReturnErrorMessage(detailQuery.error)}</p>
					<Button
						type="button"
						variant="outline"
						className="min-h-11"
						onClick={() => detailQuery.refetch()}
					>
						Try again
					</Button>
				</div>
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
							<dt className="text-muted-foreground text-xs">Branch</dt>
							<dd>{detail.branch.name}</dd>
						</div>
						<div>
							<dt className="text-muted-foreground text-xs">Sale</dt>
							<dd className="font-mono text-xs">{detail.sale.reference}</dd>
						</div>
						<div>
							<dt className="text-muted-foreground text-xs">Refund total</dt>
							<dd className="tabular-nums">
								{formatReturnMoney(
									detail.items.reduce((sum, item) => sum + item.refundMinor, 0),
								)}
							</dd>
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

					{notice ? (
						<p role="status" className="bg-muted/50 border p-3 text-sm">
							{notice}
						</p>
					) : null}

					{cancelReturn.error ? (
						<p
							role="alert"
							className="border-destructive/40 bg-destructive/5 text-destructive border p-3 text-sm"
						>
							{getReturnErrorMessage(cancelReturn.error)}
						</p>
					) : null}

					{canCustomerCancel(detail.status) ? (
						<section
							className="space-y-3"
							aria-labelledby="cancel-return-heading"
						>
							<h3
								id="cancel-return-heading"
								className="text-base font-semibold"
							>
								Cancel this return
							</h3>
							{confirmingCancel ? (
								<fieldset className="space-y-3 border p-3">
									<legend className="text-sm font-medium">
										Cancel return {detail.reference}?
									</legend>
									<p className="text-muted-foreground text-sm">
										The request is withdrawn and the items are no longer
										reserved for return. You can request a return again while
										the sale is inside the 14-day window.
									</p>
									<div className="space-y-1">
										<Label htmlFor={cancelReasonId} className="text-sm">
											Reason (optional)
										</Label>
										<Textarea
											id={cancelReasonId}
											value={cancelReason}
											onChange={(event) => setCancelReason(event.target.value)}
											maxLength={500}
											className="min-h-16"
										/>
									</div>
									<div className="flex flex-wrap gap-2">
										<Button
											type="button"
											variant="destructive"
											className="min-h-11"
											disabled={cancelReturn.isPending}
											onClick={handleCancel}
										>
											{cancelReturn.isPending
												? "Cancelling…"
												: "Confirm cancellation"}
										</Button>
										<Button
											type="button"
											variant="outline"
											className="min-h-11"
											disabled={cancelReturn.isPending}
											onClick={() => setConfirmingCancel(false)}
										>
											Keep return
										</Button>
									</div>
								</fieldset>
							) : (
								<Button
									type="button"
									variant="destructive"
									className="min-h-11"
									onClick={() => {
										cancelReturn.reset();
										setConfirmingCancel(true);
									}}
								>
									Cancel return
								</Button>
							)}
						</section>
					) : null}
				</div>
			) : null}
		</Dialog>
	);
}
